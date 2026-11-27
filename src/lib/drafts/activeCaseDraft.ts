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
  /** Hash of photo, note and masks; any change to them drops the approval. */
  material: string;
  approvedMaterial: string | null;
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

export async function materialHash(draft: Pick<ActiveCaseDraft, 'rawPhoto' | 'note' | 'masks'>): Promise<string> {
  const photo = draft.rawPhoto ? new Uint8Array(await draft.rawPhoto.arrayBuffer()) : new Uint8Array();
  const text = new TextEncoder().encode(JSON.stringify([draft.rawPhoto?.type ?? null, draft.note, draft.masks]));
  const bytes = new Uint8Array(photo.length + 1 + text.length);
  bytes.set(photo);
  bytes[photo.length] = 0;
  bytes.set(text, photo.length + 1);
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

export interface DraftStore {
  load(id: string): Promise<ActiveCaseDraft | null>;
  /** Persists the draft; rejects with `DraftStoreError` so the screen can show that the draft is not saved. */
  save(draft: ActiveCaseDraft): Promise<void>;
  /** Records consent for the material as it is stored now. */
  approve(id: string): Promise<void>;
  isApproved(id: string): Promise<boolean>;
  remove(id: string): Promise<void>;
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

  async function write(fn: (store: IDBObjectStore) => void, failure: string): Promise<void> {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      fn(tx.objectStore(STORE));
      await done(tx);
    } catch (cause) {
      throw new DraftStoreError(failure, { cause });
    }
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
      const previous = await read(draft.id);
      const approvedMaterial = previous?.approvedMaterial === material ? material : null;
      const record: StoredDraft = { draft: { ...draft, review: filterReview(draft.review) }, material, approvedMaterial };
      await write((s) => s.put(record, draft.id), 'The draft could not be saved on this device.');
    }),
    approve: (id) => serial(async () => {
      const stored = await read(id);
      if (!stored) throw new DraftStoreError(`No draft ${id} to approve.`);
      await write((s) => s.put({ ...stored, approvedMaterial: stored.material }, id), 'The approval could not be saved on this device.');
    }),
    async isApproved(id) {
      const stored = await read(id);
      return !!stored && stored.approvedMaterial === stored.material;
    },
    remove: (id) => serial(() => write((s) => s.delete(id), 'The draft could not be removed from this device.')),
    close() {
      db.close();
    },
  };
}
