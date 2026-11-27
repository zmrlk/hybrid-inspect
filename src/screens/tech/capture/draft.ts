import type { ActiveCaseDraft } from '../../../domain';
import { openDraftStore, type DraftStore } from '../../../lib/drafts/activeCaseDraft';

const emptyCard = { equipment: null, serialNumber: null, symptom: null, workDone: null, nextStep: null, severity: null };
export type MaterialEdit = Partial<Pick<ActiveCaseDraft, 'rawPhoto' | 'note'>>;

function caseId(): string {
  const url = new URL(location.href);
  const existing = url.searchParams.get('case');
  if (existing) return existing;
  const id = crypto.randomUUID();
  url.searchParams.set('case', id);
  history.replaceState(history.state, '', url);
  return id;
}

function blankDraft(id: string): ActiveCaseDraft {
  const now = new Date().toISOString();
  return {
    id, workOrderId: null, visitId: null, deviceId: null,
    rawPhoto: null, note: '', masks: [], review: null, maskedExport: null, card: emptyCard,
    site: null, startedAt: now, updatedAt: now,
  };
}

// A return to Capture must see the edit queued just before leaving the route.
let lastWrite = Promise.resolve();
let database: Promise<DraftStore> | undefined;
export async function openCaptureDraft() {
  const id = caseId();
  database ??= openDraftStore().catch((error) => {
    database = undefined;
    throw error;
  });
  const store = await database;
  await lastWrite;
  const draft = await store.load(id) ?? blankDraft(id);
  let pending: MaterialEdit = {};

  async function flush() {
    if (!Object.keys(pending).length) return;
    const change = pending;
    pending = {};
    try {
      // Merge only the changed fields if another tab is editing this case.
      await navigator.locks.request('capture:' + id, async () => {
        const current = await store.load(id) ?? draft;
        await store.save({
          ...current, ...change, updatedAt: new Date().toISOString(), review: null,
          maskedExport: null, masks: 'rawPhoto' in change ? [] : current.masks, card: emptyCard,
        });
      });
    } catch (error) {
      pending = { ...change, ...pending };
      throw error;
    }
  }

  return {
    draft,
    save(change: MaterialEdit) {
      pending = { ...pending, ...change };
      const write = lastWrite.then(flush);
      lastWrite = write.catch(() => {});
      return write;
    },
  };
}
