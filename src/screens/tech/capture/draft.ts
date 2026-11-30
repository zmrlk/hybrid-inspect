import type { ActiveCaseDraft } from '../../../domain';
import type { DraftStore } from '../../../lib/drafts/activeCaseDraft';

const emptyCard = { equipment: null, serialNumber: null, symptom: null, workDone: null, nextStep: null, severity: null };
export type MaterialEdit = Partial<Pick<ActiveCaseDraft, 'rawPhoto' | 'note'>>;

function blankDraft(id: string): ActiveCaseDraft {
  const now = new Date().toISOString();
  return {
    id, workOrderId: null, visitId: null, deviceId: null,
    rawPhoto: null, note: '', masks: [], review: null, maskedExport: null, card: emptyCard,
    site: null, startedAt: now, updatedAt: now,
  };
}

/** A local case starts with the technician's device, without inventing a network visit. */
export async function startDeviceCapture(id: string, store: DraftStore, device: { id: string; model: string; serialNumber: string }) {
  await navigator.locks.request('capture:' + id, async () => {
    const draft = await store.load(id) ?? blankDraft(id);
    if (draft.deviceId === device.id) return;
    if (draft.deviceId || draft.workOrderId || draft.visitId || draft.rawPhoto || draft.review || draft.maskedExport) {
      throw new Error('This case already has an assignment or evidence.');
    }
    await store.save({ ...draft, deviceId: device.id,
      card: { ...draft.card, equipment: device.model, serialNumber: device.serialNumber || null } });
  });
}

// A return to Capture must see the edit queued just before leaving the route.
let lastWrite: Promise<unknown> = Promise.resolve();
export async function openCaptureDraft(id: string, store: DraftStore) {
  await lastWrite;
  const draft = await store.load(id) ?? blankDraft(id);
  let pending: MaterialEdit = {};

  async function flush() {
    if (!Object.keys(pending).length) return;
    const change = pending;
    pending = {};
    try {
      // Merge only the changed fields if another tab is editing this case.
      return await navigator.locks.request('capture:' + id, async () => {
        const current = await store.load(id) ?? draft;
        return store.save({
          ...current, ...change, updatedAt: new Date().toISOString(), review: null,
          maskedExport: null, masks: 'rawPhoto' in change ? [] : current.masks, card: current.deviceId && !current.visitId && !current.workOrderId
            ? { ...emptyCard, equipment: current.card.equipment, serialNumber: current.card.serialNumber } : emptyCard,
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
