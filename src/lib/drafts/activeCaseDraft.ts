/**
 * Device-only store for the case being captured (screens T3–T8), one IndexedDB record per case id.
 * Nothing here touches the network; drafts cross to the cloud only as an approved export.
 */
import type { ActiveCaseDraft } from '../../domain';
import type { LocalReview } from '../contracts';
import { redactDescription } from '../privacy/description';

const DB_NAME = 'redactbay-drafts';
const STORE = 'activeCaseDrafts';

interface StoredDraft {
  draft: ActiveCaseDraft;
  /** Hash of {@link ApprovedMaterial}; any change to it drops the approval. */
  material: string;
  approvedMaterial: string | null;
  approvalId?: string;
}

export class DraftStoreError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'DraftStoreError';
  }
}

/**
 * Finding values read from the photo or note (privacy class N) must never be persisted,
 * so a stored review keeps only filtered finding descriptions.
 */
export function filterReview(review: LocalReview | null): LocalReview | null {
  if (!review) return null;
  return { ...review, findings: review.findings.map((f) => ({ ...f, description: redactDescription(f.description) })) };
}

/**
 * Everything an approval covers: every field that can leave the device or decided what leaves it
 * (photo, note, masks, card with the nameplate read, review, masked export, site contact, device, visit).
 * Only the draft's identity and timestamps are outside it.
 */
export type ApprovedMaterial = Omit<ActiveCaseDraft, 'id' | 'startedAt' | 'updatedAt'>;

const blobBytes = async (blob: Blob | null) => (blob ? new Uint8Array(await blob.arrayBuffer()) : new Uint8Array());

export async function materialHash(draft: ApprovedMaterial): Promise<string> {
  const photo = await blobBytes(draft.rawPhoto);
  const exported = await blobBytes(draft.maskedExport);
  const text = new TextEncoder().encode(JSON.stringify([
    draft.rawPhoto?.type ?? null, photo.length, draft.maskedExport?.type ?? null, exported.length,
    draft.note, draft.masks, draft.card, filterReview(draft.review), draft.site,
    draft.deviceId, draft.visitId, draft.workOrderId,
  ]));
  const bytes = new Uint8Array(photo.length + exported.length + text.length);
  bytes.set(photo);
  bytes.set(exported, photo.length);
  bytes.set(text, photo.length + exported.length);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('transaction aborted'));
  });
}

export interface SaveResult {
  /** True when the stored draft was approved and this save changed what the approval covers. */
  approvalRevoked: boolean;
}

export interface DraftStore {
  load(id: string): Promise<ActiveCaseDraft | null>;
  /**
   * Persists the draft and, in the same transaction, withdraws the approval when anything in
   * {@link ApprovedMaterial} differs from what was approved, so no reader can see changed material with the old consent.
   * Rejects with `DraftStoreError` so the screen can show that the draft is not saved.
   */
  save(draft: ActiveCaseDraft): Promise<SaveResult>;
  /** With a receipt, rejects if the stored material changed since the preview was prepared. */
  approve(id: string, receipt?: { draft: ActiveCaseDraft; id: string }): Promise<void>;
  /** A receipt scopes withdrawal to its own preview. Job-note edits withdraw any receipt for the case. */
  withdraw(id: string, approvalId?: string): Promise<void>;
  isApproved(id: string, approvalId?: string): Promise<boolean>;
  remove(id: string): Promise<void>;
  /**
   * Removes the draft only if it is still the version given: same {@link ApprovedMaterial} and same `updatedAt`
   * (screens bump `updatedAt` on every edit, including a new visit assignment). Use after the case was sent,
   * so an edit made meanwhile is kept. Resolves to whether the draft was removed.
   */
  removeIfUnchanged(draft: ActiveCaseDraft): Promise<boolean>;
  /**
   * Approved drafts on this device, i.e. cases waiting to be sent; the export flow removes a draft once its case
   * is written. Drafts are kept per device, not per sandbox or technician.
   */
  countApproved(): Promise<number>;
  /** Calls `onChange` after every committed write, also from another tab of the same origin. */
  subscribe(onChange: () => void): () => void;
  close(): void;
}

export async function openDraftStore(factory: IDBFactory = indexedDB, name = DB_NAME): Promise<DraftStore> {
  let db: IDBDatabase;
  try {
    const open = factory.open(name, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    db = await request(open);
  } catch (cause) {
    throw new DraftStoreError('Draft storage is not available on this device.', { cause });
  }

  async function read(id: string): Promise<StoredDraft | undefined> {
    return request(db.transaction(STORE).objectStore(STORE).get(id)) as Promise<StoredDraft | undefined>;
  }

  const listeners = new Set<() => void>();
  const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(`${name}:changes`);
  const changed = () => listeners.forEach((l) => l());
  if (channel) channel.onmessage = changed;

  /**
   * Reads the record and writes its replacement in one readwrite transaction, which IndexedDB keeps
   * exclusive across tabs. `next` returns the new record, `'delete'` or `'keep'`; throwing aborts the transaction.
   * Subscribers hear only about transactions that wrote something.
   */
  async function update(
    id: string,
    next: (previous: StoredDraft | undefined) => StoredDraft | 'delete' | 'keep',
    failure: string,
  ): Promise<StoredDraft | undefined> {
    let previous: StoredDraft | undefined;
    let rejected: unknown = null;
    let wrote = false;
    try {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      const get = store.get(id);
      get.onsuccess = () => {
        previous = get.result as StoredDraft | undefined;
        try {
          const record = next(previous);
          if (record === 'delete') store.delete(id);
          else if (record !== 'keep') store.put(record, id);
          wrote = record !== 'keep';
        } catch (error) {
          rejected = error;
          tx.abort();
        }
      };
      await done(tx);
    } catch (cause) {
      throw rejected instanceof DraftStoreError ? rejected : new DraftStoreError(failure, { cause: rejected ?? cause });
    }
    if (wrote) {
      changed();
      channel?.postMessage(null);
    }
    return previous;
  }

  // Writes run one at a time so a slow save of an older edit cannot overwrite a newer one.
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const next = queue.then(fn, fn);
    queue = next.catch(() => undefined);
    return next;
  };

  return {
    async load(id) {
      return (await read(id))?.draft ?? null;
    },
    save: (draft) => serial(async () => {
      const material = await materialHash(draft);
      const record = { draft: { ...draft, review: filterReview(draft.review) }, material };
      let approvalRevoked = false;
      await update(draft.id, (previous) => {
        approvalRevoked = !!previous?.approvedMaterial && previous.approvedMaterial !== material;
        return { ...record, approvalId: approvalRevoked ? undefined : previous?.approvalId, approvedMaterial: approvalRevoked ? null : previous?.approvedMaterial ?? null };
      }, 'The draft could not be saved on this device.');
      return { approvalRevoked };
    }),
    approve: (id, receipt) => serial(async () => {
      const expected = receipt && await materialHash(receipt.draft);
      await update(id, stored => {
        if (!stored || (expected && stored.material !== expected)) throw new DraftStoreError('The draft changed before approval.');
        return { ...stored, approvedMaterial: stored.material, approvalId: receipt?.id };
      }, 'The approval could not be saved on this device.');
    }),
    withdraw: (id, approvalId) => serial(async () => {
      await update(id, stored => stored?.approvedMaterial && (!approvalId || stored.approvalId === approvalId)
        ? { ...stored, approvedMaterial: null, approvalId: undefined } : 'keep', 'The approval could not be withdrawn.');
    }),
    async isApproved(id, approvalId) {
      const stored = await read(id);
      return !!stored && stored.approvedMaterial === stored.material && (!approvalId || stored.approvalId === approvalId);
    },
    remove: (id) => serial(() => update(id, () => 'delete', 'The draft could not be removed from this device.').then(() => undefined)),
    removeIfUnchanged: (draft) => serial(async () => {
      const material = await materialHash(draft);
      let removed = false;
      await update(draft.id, (stored) => {
        removed = !!stored && stored.material === material && stored.draft.updatedAt === draft.updatedAt;
        return removed ? 'delete' : 'keep';
      }, 'The draft could not be removed from this device.');
      return removed;
    }),
    async countApproved() {
      const all = (await request(db.transaction(STORE).objectStore(STORE).getAll())) as StoredDraft[];
      return all.filter((d) => d.approvedMaterial === d.material).length;
    },
    subscribe(onChange) {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    close() {
      listeners.clear();
      channel?.close();
      db.close();
    },
  };
}
