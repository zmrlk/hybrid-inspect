import { CaseImageSpec, checkCaseImage, parse, type CaseImage } from '../../domain';
import { type AssignmentLocks, visitAssignments } from './visitAssignments';
import { walkthroughImage } from './seed/images';
import {
  COLLECTIONS, scheduledOrder, checkApproval, keyOf, matches, planCloseVisit,
  type CollectionName, type DemoSeed, type DocOf, type Repository, type Unsubscribe, type Where,
} from '../repository';

type Store = Map<CollectionName, Map<string, unknown>>;

type Wire =
  | { t: 'put'; c: CollectionName; doc: unknown }
  | { t: 'remove'; c: CollectionName; key: string }
  | { t: 'image'; caseId: string; image: unknown }
  | { t: 'hello' }
  | { t: 'state'; docs: [CollectionName, unknown[]][]; images?: [string, unknown][] };

interface Listener { c: CollectionName; hit: (doc: unknown) => boolean; emit: () => void }

export interface MemoryRepository extends Repository {
  /** Stops listening to other tabs; local reads and writes keep working. */
  close(): void;
}

/** Bytes from another tab may be a typed array of another realm; copying them makes `instanceof` hold here. */
const imageFrom = (v: unknown): CaseImage => {
  const raw = v as { jpeg?: ArrayLike<number> };
  return parse(CaseImageSpec, { ...raw, jpeg: raw?.jpeg ? new Uint8Array(raw.jpeg) : raw?.jpeg }, 'image');
};

const isCollection = (c: unknown): c is CollectionName => typeof c === 'string' && Object.hasOwn(COLLECTIONS, c);

/**
 * In-memory sandbox shared by every tab of the same `demoId` through a `BroadcastChannel`.
 * A tab that opens later asks the others for their state and adopts the first answer;
 * without another tab it starts from `seed`.
 * ponytail: last write wins per document and the late-tab handshake is not ordered against writes
 * made in the same instant; the Firestore adapter replaces this for anything beyond a demo.
 */
export function createMemoryRepository(
  demoId: string, seed: DemoSeed = {}, locks: AssignmentLocks | null = globalThis.navigator?.locks ?? null,
): MemoryRepository {
  const store: Store = new Map(Object.keys(COLLECTIONS).map((c) => [c as CollectionName, new Map()]));
  const listeners = new Set<Listener>();
  /** Masked images by case id, kept beside the cases as Firestore keeps them in `cases/{id}/image/main`. */
  let images = new Map<string, CaseImage>();
  const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(`redactbay-demo:${demoId}`);
  const assignments = channel && locks ? visitAssignments(demoId, locks) : null;
  let adoptedPeerState = false;
  let lastChange: string | null = null;
  const syncListeners = new Set<(at: string | null) => void>();
  const changed = () => {
    lastChange = new Date().toISOString();
    for (const l of [...syncListeners]) l(lastChange);
  };

  const validate = <C extends CollectionName>(c: C, doc: unknown): DocOf<C> =>
    parse(COLLECTIONS[c].spec, doc, `${c}`) as DocOf<C>;

  const notify = (c: CollectionName, before: unknown, after: unknown) => {
    for (const l of [...listeners]) {
      if (l.c === c && ((before !== undefined && l.hit(before)) || (after !== undefined && l.hit(after)))) l.emit();
    }
  };

  const applyPut = <C extends CollectionName>(c: C, doc: DocOf<C>) => {
    const docs = store.get(c)!;
    const key = keyOf(c, doc);
    const before = docs.get(key);
    docs.set(key, doc);
    changed();
    notify(c, before, doc);
  };

  const applyRemove = (c: CollectionName, key: string) => {
    const docs = store.get(c)!;
    const before = docs.get(key);
    if (before === undefined) return;
    docs.delete(key);
    changed();
    notify(c, before, undefined);
  };

  for (const c of Object.keys(COLLECTIONS) as CollectionName[]) {
    const docs = seed[c] ?? [];
    for (const doc of docs) store.get(c)!.set(keyOf(c, validate(c, doc)), validate(c, doc));
  }

  for (const c of seed.cases ?? []) {
    const image = walkthroughImage(c);
    if (image) {
      checkCaseImage(c, image);
      images.set(c.id, image);
    }
  }

  if (channel) {
    channel.onmessage = (e: MessageEvent<Wire>) => {
      const m = e.data;
      try {
        if (m.t === 'put' && isCollection(m.c)) applyPut(m.c, validate(m.c, m.doc));
        else if (m.t === 'remove' && isCollection(m.c) && typeof m.key === 'string') applyRemove(m.c, m.key);
        else if (m.t === 'image' && typeof m.caseId === 'string') images.set(m.caseId, imageFrom(m.image));
        else if (m.t === 'hello') {
          channel.postMessage({ t: 'state', docs: [...store].map(([c, d]) => [c, [...d.values()]]), images: [...images] } satisfies Wire);
        }
        else if (m.t === 'state' && !adoptedPeerState) {
          adoptedPeerState = true;
          const next: Store = new Map([...store.keys()].map((c) => [c, new Map()]));
          for (const [c, docs] of m.docs) {
            if (isCollection(c)) for (const doc of docs) next.get(c)!.set(keyOf(c, validate(c, doc)), validate(c, doc));
          }
          for (const c of store.keys()) store.set(c, next.get(c)!);
          images = new Map((m.images ?? []).map(([id, img]) => [id, imageFrom(img)]));
          changed();
          for (const l of [...listeners]) l.emit();
        }
      } catch {
        // A malformed message from another tab is dropped; the local store stays valid.
      }
    };
    channel.postMessage({ t: 'hello' } satisfies Wire);
  }

  const query = <C extends CollectionName>(c: C, where: Where<C>): DocOf<C>[] =>
    [...store.get(c)!.values()].filter((d) => matches(d as DocOf<C>, where)).map((d) => structuredClone(d) as DocOf<C>);

  const listen = (c: CollectionName, hit: (doc: unknown) => boolean, emitNow: () => void): Unsubscribe => {
    let active = true;
    const l: Listener = { c, hit, emit: () => active && emitNow() };
    listeners.add(l);
    queueMicrotask(l.emit);
    return () => {
      active = false;
      listeners.delete(l);
    };
  };

  const write = <C extends CollectionName>(c: C, doc: DocOf<C>) => {
    applyPut(c, doc);
    channel?.postMessage({ t: 'put', c, doc } satisfies Wire);
  };

  return {
    demoId,
    async get(c, key) {
      const doc = store.get(c)!.get(key);
      return doc === undefined ? null : structuredClone(doc) as DocOf<typeof c>;
    },
    async list(c, where = {}) {
      return query(c, where);
    },
    async put(c, doc) {
      write(c, validate(c, doc));
    },
    async remove(c, key) {
      applyRemove(c, key);
      channel?.postMessage({ t: 'remove', c, key } satisfies Wire);
    },
    subscribe(c, where, onChange) {
      return listen(c, (d) => matches(d as DocOf<typeof c>, where), () => onChange(query(c, where)));
    },
    subscribeDoc(c, key, onChange) {
      return listen(c, (d) => keyOf(c, d as DocOf<typeof c>) === key, () => {
        const doc = store.get(c)!.get(key);
        onChange(doc === undefined ? null : structuredClone(doc) as DocOf<typeof c>);
      });
    },
    async approveCase(approval) {
      const { sharedCase, audit, image } = checkApproval(approval);
      if (store.get('cases')!.has(sharedCase.id)) return false;
      // The image goes first so a tab notified about the new case can already read it.
      if (image) {
        images.set(sharedCase.id, image);
        channel?.postMessage({ t: 'image', caseId: sharedCase.id, image } satisfies Wire);
      }
      write('auditEvents', audit);
      write('cases', sharedCase);
      return true;
    },
    async getCaseImage(caseId) {
      const image = images.get(caseId);
      return image ? { ...image, jpeg: new Uint8Array(image.jpeg) } : null;
    },
    async scheduleVisit(expected, visit, creating) {
      const clean = validate('visits', visit);
      const assign = (reserve?: () => void) => {
        const current = store.get('workOrders')!.get(expected.id) as DocOf<'workOrders'> | undefined;
        const last = current?.visitIds.at(-1);
        const previous = last && store.get('visits')!.get(last) as DocOf<'visits'> | undefined;
        const order = scheduledOrder(expected, current ?? null, clean, previous || null, creating);
        reserve?.();
        write('visits', clean);
        write('workOrders', order);
      };
      if (assignments) await assignments.commit(expected.id, clean.sequence, assign);
      // Without Web Locks the synchronous check and write protect assignments within this tab.
      else assign();
    },

    async closeVisit(req) {
      // Plans and writes with no await in between, so no other write of this tab can interleave.
      const visit = store.get('visits')!.get(req.visitId) as DocOf<'visits'> | undefined ?? null;
      const plan = planCloseVisit(req, {
        visit,
        workOrder: visit ? (store.get('workOrders')!.get(visit.workOrderId) as DocOf<'workOrders'> | undefined) ?? null : null,
        vanStock: visit ? query('partStock', { location: 'van', ownerId: visit.technicianId }) : [],
        claimExists: !!req.claimDraft && store.get('claims')!.has(req.claimDraft.id),
      }, new Date().toISOString());
      if (!plan) return false;
      for (const s of plan.stock) write('partStock', s);
      if (plan.claim) write('claims', plan.claim);
      write('workOrders', plan.workOrder);
      write('visits', plan.visit);
      return true;
    },
    lastConfirmedSync(onChange) {
      syncListeners.add(onChange);
      onChange(lastChange);
      return () => void syncListeners.delete(onChange);
    },
    close() {
      assignments?.close();
      channel?.close();
    },
  };
}
