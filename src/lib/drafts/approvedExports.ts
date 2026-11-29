import type { AppContext } from '../../app/context.svelte';
import { checkApproval, type CaseApproval } from '../../data/repository';
import { exportScope } from './exportCount.svelte';
import { defineStrings } from '../i18n/index.svelte';

export const copy = defineStrings({
  en: {
    connected: 'Online',
    disconnected: 'Offline',
    queued: 'Approved export waiting to send',
    conflict: 'Another version of this case was already approved.',
    retry: 'Retry export',
    noModel: 'Ask the network to review the case when connected.',
  },
  pl: {
    connected: 'W sieci',
    disconnected: 'Bez sieci',
    queued: 'Zatwierdzony eksport czeka na wysłanie',
    conflict: 'Zatwierdzono już inną wersję tej sprawy.',
    retry: 'Ponów eksport',
    noModel: 'Po połączeniu poproś sieć serwisową o sprawdzenie sprawy.',
  },
});

export const scopeOf = (app: AppContext) => exportScope(app.session.demoId, app.session.uid, app.technicianId);
const prefix = 'redactbay-approved:';

async function access<T>(scope: string, mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open(prefix + scope, 1);
    open.onupgradeneeded = () => open.result.createObjectStore('exports');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => resolve(open.result);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('exports', mode);
      const request = operation(tx.objectStore('exports'));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

const changes = () => new BroadcastChannel('redactbay-approved-changes');
function notify(scope: string) {
  const channel = changes();
  channel.postMessage(scope);
  channel.close();
}
export function watchExports(scope: string, fn: () => void) {
  const channel = changes();
  channel.onmessage = event => { if (event.data === scope) fn(); };
  return () => channel.close();
}
export const pendingExport = (scope: string, id: string): Promise<CaseApproval | undefined> =>
  access(scope, 'readonly', store => store.get(id));
export const pendingIds = (scope: string) => access(scope, 'readonly', store => store.getAllKeys());

/** Keep the exact consent snapshot, independent of later edits to the raw draft. */
export async function queueExport(scope: string, approval: CaseApproval) {
  const clean = checkApproval(approval);
  await navigator.locks.request(prefix + scope, async () => {
    const old = await pendingExport(scope, clean.sharedCase.id);
    if (old && old.sharedCase.payload.version !== clean.sharedCase.payload.version) throw new Error(copy.conflict);
    if (!old) await access(scope, 'readwrite', store => store.add(clean, clean.sharedCase.id));
  });
  notify(scope);
}

/** Serialize reconnects across tabs. A crashed tab can retry the repository's idempotent case creation. */
export async function flushExports(app: AppContext) {
  const scope = scopeOf(app);
  const repo = app.repo;
  await navigator.locks.request(prefix + scope, async () => {
    for (const key of await pendingIds(scope)) {
      const id = String(key);
      const approval = await pendingExport(scope, id);
      if (!approval || !navigator.onLine || scope !== scopeOf(app) || app.repo !== repo || !app.session.can('case.capture')) return;
      if (!await repo.approveCase(approval)) {
        const saved = await repo.get('cases', id);
        if (saved?.payload.version !== approval.sharedCase.payload.version || saved.payload.imageSha256 !== approval.sharedCase.payload.imageSha256) throw new Error(copy.conflict);
      }
      await access(scope, 'readwrite', store => store.delete(id));
      notify(scope);
    }
  });
}
