import { pendingExport, scopeOf, watchExports } from '../../../lib/drafts/approvedExports';
import { useApp } from '../../../app/context.svelte';
import type { ConnectionStatus } from '../../../data/firestore/repository';
import type { SharedCase } from '../../../domain';

/** The selected case is visible only while the session can read it as its assigned technician. */
export function useAssignedCase() {
  const app = useApp();
  let current = $state.raw<SharedCase | null | undefined>(undefined);
  let online = $state(navigator.onLine);
  let status = $state.raw<ConnectionStatus | null>(null);

  $effect(() => {
    const sync = () => { online = navigator.onLine; };
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
    };
  });
  $effect(() => {
    status = null;
    const repo = app.repo;
    if ('watchStatus' in repo && typeof repo.watchStatus === 'function') {
      return repo.watchStatus((value: ConnectionStatus) => { status = value; });
    }
  });
  $effect(() => {
    current = undefined;
    const technicianId = app.technicianId;
    if (!technicianId) { current = null; return; }
    const repo = app.repo;
    const scope = scopeOf(app);
    const id = app.activeCaseId;
    let active = true;
    let stop: (() => void) | undefined;
    const refresh = async () => {
      const entry = await pendingExport(scope, id).catch(() => undefined);
      if (!active) return;
      if (entry) {
        stop?.();
        stop = undefined;
        current = entry.sharedCase;
      } else {
        stop ??= repo.subscribe('cases', { id, technicianId }, records => { current = records[0] ?? null; });
      }
    };
    const off = watchExports(scope, refresh);
    void refresh();
    return () => { active = false; off(); stop?.(); };
  });
  return {
    app, get current() { return current; }, get unavailable() { return !!(status?.released || status?.error); },
    get connected() { return online && (status?.online ?? true); },
  };
}
