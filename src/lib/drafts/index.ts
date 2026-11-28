import type { ServiceCard } from '../contracts';
import { isMaskedExport, PAYLOAD_CARD_FIELDS } from '../privacy/payload';

/** Single switch for offline support: drafts in IndexedDB and the service worker. */
export const OFFLINE_DRAFTS = true;

export type DraftStatus = 'pending' | 'sent' | 'failed';

/** Only the card and the masked export are stored; the raw photo and the note never are. */
export interface Draft {
  id: string;
  card: ServiceCard;
  image: Blob;
  createdAt: string;
  status: DraftStatus;
  error?: string;
}

const DB_NAME = 'hybrid-inspect';
const STORE = 'drafts';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, op: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = op(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** @throws Error when the image is not an export from `maskForCloud`. */
export async function saveDraft(card: ServiceCard, maskedImage: Blob): Promise<Draft> {
  if (!isMaskedExport(maskedImage)) throw new Error('Only the masked export can be saved as a draft.');
  const clean = Object.fromEntries(PAYLOAD_CARD_FIELDS.map((f) => [f, card[f] ?? null])) as unknown as ServiceCard;
  const draft: Draft = { id: crypto.randomUUID(), card: clean, image: maskedImage, createdAt: new Date().toISOString(), status: 'pending' };
  await run('readwrite', (s) => s.put(draft));
  return draft;
}

/** Newest first. */
export async function listDrafts(): Promise<Draft[]> {
  const all = await run('readonly', (s) => s.getAll() as IDBRequest<Draft[]>);
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function setDraftStatus(id: string, status: DraftStatus, error?: string): Promise<void> {
  const draft = await run('readonly', (s) => s.get(id) as IDBRequest<Draft | undefined>);
  if (!draft) return;
  await run('readwrite', (s) => s.put({ ...draft, status, error }));
}

export async function deleteDraft(id: string): Promise<void> {
  await run('readwrite', (s) => s.delete(id));
}
