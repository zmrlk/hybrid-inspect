import {
  Bytes, Timestamp, collection, doc, getDoc, getDocFromCache, getDocs, onSnapshot, query, waitForPendingWrites, where as fsWhere, writeBatch,
  runTransaction, deleteDoc, setDoc, type DocumentData, type DocumentReference, type DocumentSnapshot, type Firestore,
  type Query,
} from 'firebase/firestore';
import { CaseImageSpec, parse, type CaseImage } from '../../domain';
import {
  COLLECTIONS, scheduledOrder, checkApproval, keyOf, planCloseVisit,
  type CaseApproval, type CollectionName, type DocOf, type Repository, type Unsubscribe, type Where,
} from '../repository';

/** Why every live subscription of the repository was released. */
export type ReleaseReason = 'closed' | 'role_changed' | 'membership_removed';

export interface ConnectionStatus {
  /** False while the client cannot reach Firestore; reads then come from the local cache. */
  online: boolean;
  /** Writes sent by this repository and not yet confirmed by the server; they are retried automatically. */
  pendingWrites: number;
  /** Last listener error code (e.g. `permission-denied`), cleared when the connection is confirmed again. */
  error: string | null;
  /** Set once the repository released its subscriptions; it must then be recreated. */
  released: ReleaseReason | null;
}

export type { CaseApproval };

export interface FirestoreRepository extends Repository {
  /** Calls `onStatus` now and after every change. */
  watchStatus(onStatus: (status: ConnectionStatus) => void): Unsubscribe;
  /** Releases every subscription (session ended or user signed out). Further subscriptions are refused. */
  close(): void;
}

/** Firestore values the domain does not use: timestamps become ISO strings, bytes become `Uint8Array`. */
function fromFirestore(v: unknown): unknown {
  if (v instanceof Timestamp) return v.toDate().toISOString();
  if (v instanceof Bytes) return v.toUint8Array();
  if (Array.isArray(v)) return v.map(fromFirestore);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fromFirestore(x)]));
  return v;
}

function toFirestore(v: unknown): unknown {
  if (v instanceof Uint8Array) return Bytes.fromUint8Array(v);
  if (Array.isArray(v)) return v.map(toFirestore);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toFirestore(x)]));
  return v;
}

/**
 * A van stock line changed by a visit close carries the visit's id in Firestore only, so the rules can check
 * the change against that visit; it is not part of the domain contract and is dropped on read.
 */
const CLOSED_BY = 'lastVisitId';

const codeOf = (e: unknown) => (e as { code?: string })?.code ?? 'unknown';
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The repository of one signed-in member (`uid`) in the sandbox `demos/{demoId}`.
 * Create a new one after the user or the sandbox changes. A change of the member's roles or permissions,
 * or removal of the membership, releases every subscription (see {@link ConnectionStatus.released}),
 * because the rules no longer match the queries the screens opened.
 *
 * `messages` live under `cases/{caseId}/messages`, so they are listed and subscribed only with a `caseId`
 * filter and cannot be read by key alone.
 */
export function createFirestoreRepository(db: Firestore, demoId: string, uid: string): FirestoreRepository {
  const base = `demos/${demoId}`;
  const releases = new Set<() => void>();
  const statusListeners = new Set<(s: ConnectionStatus) => void>();
  let status: ConnectionStatus = { online: true, pendingWrites: 0, error: null, released: null };
  let synced: string | null = null;
  const syncListeners = new Set<(at: string | null) => void>();
  const confirmed = () => {
    synced = new Date().toISOString();
    for (const l of [...syncListeners]) l(synced);
  };

  const setStatus = (patch: Partial<ConnectionStatus>) => {
    const next = { ...status, ...patch };
    if (same(next, status)) return;
    status = next;
    for (const l of [...statusListeners]) l({ ...status });
  };

  const validate = <C extends CollectionName>(c: C, d: unknown): DocOf<C> => parse(COLLECTIONS[c].spec, d, c) as DocOf<C>;
  const decode = <C extends CollectionName>(c: C, data: DocumentData): DocOf<C> => {
    const d = fromFirestore(data) as Record<string, unknown>;
    if (c === 'partStock') delete d[CLOSED_BY];
    return validate(c, d);
  };
  const fromSnap = <C extends CollectionName>(c: C, s: DocumentSnapshot) => (s.exists() ? decode(c, s.data()) : null);

  const caseIdOf = (c: CollectionName, w: Record<string, unknown> | undefined): string => {
    const caseId = w?.caseId;
    if (typeof caseId !== 'string') throw new Error(`${c} must be filtered by caseId`);
    return caseId;
  };
  const collectionPath = (c: CollectionName, w?: Record<string, unknown>) =>
    c === 'messages' ? `${base}/cases/${caseIdOf(c, w)}/messages` : `${base}/${c}`;
  const docRef = <C extends CollectionName>(c: C, key: string, d?: DocOf<C>): DocumentReference =>
    doc(db, collectionPath(c, d as Record<string, unknown> | undefined), key);
  const toQuery = <C extends CollectionName>(c: C, w: Where<C> = {}): Query => {
    const entries = Object.entries(w).filter(([, v]) => v !== undefined);
    return query(collection(db, collectionPath(c, w)), ...entries.map(([k, v]) => fsWhere(k, '==', v)));
  };
  const refuseKeyOnly = (c: CollectionName) => {
    if (c === 'messages') throw new Error('messages are read per case: use list or subscribe with caseId');
  };

  /** Tracks a write in `pendingWrites`; a server-side refusal of a retried, already applied write counts as success. */
  const write = async (op: () => Promise<void>, alreadyApplied: () => Promise<boolean>) => {
    setStatus({ pendingWrites: status.pendingWrites + 1 });
    try {
      await op();
      confirmed();
    } catch (e) {
      if (codeOf(e) !== 'permission-denied' || !(await alreadyApplied().catch(() => false))) throw e;
      confirmed();
    } finally {
      setStatus({ pendingWrites: status.pendingWrites - 1 });
    }
  };

  const track = (stop: () => void): Unsubscribe => {
    if (status.released) throw new Error(`repository released: ${status.released}`);
    let active = true;
    const release = () => {
      if (!active) return;
      active = false;
      releases.delete(release);
      stop();
    };
    releases.add(release);
    return release;
  };

  /**
   * Rules that read the document itself (or the parent case of messages) refuse a listener while this
   * device's write of it is still pending: the local cache already has the document, the server not yet.
   * Such a listener opens once this device's writes are acknowledged; any other opens at once.
   */
  const afterOwnWrite = (ref: DocumentReference, open: () => Unsubscribe): Unsubscribe => {
    let stop: Unsubscribe | null = null;
    let stopped = false;
    getDocFromCache(ref)
      .then((s) => (s.metadata.hasPendingWrites ? waitForPendingWrites(db) : undefined), () => undefined)
      .then(() => { if (!stopped) stop = open(); }, onError);
    return track(() => { stopped = true; stop?.(); });
  };

  const releaseAll = (reason: ReleaseReason) => {
    if (status.released) return;
    for (const r of [...releases]) r();
    setStatus({ released: reason });
  };

  const onError = (e: unknown) => setStatus({ error: codeOf(e) });
  /** A document that fails the contract is reported, not delivered: the screen keeps its last good state. */
  const guarded = <T>(emit: (v: T) => void, read: () => T) => {
    try {
      emit(read());
    } catch (e) {
      onError(e instanceof Error && e.name === 'DomainValidationError' ? { code: 'invalid-data' } : e);
    }
  };

  // The member's own document drives the connection state and the release on a role change.
  let firstMembership: unknown;
  const stopMembership = onSnapshot(doc(db, `${base}/memberships/${uid}`), { includeMetadataChanges: true }, (s) => {
    setStatus({ online: !s.metadata.fromCache, ...(s.metadata.fromCache ? {} : { error: null }) });
    if (s.metadata.fromCache) return;
    if (!s.metadata.hasPendingWrites && status.pendingWrites === 0) confirmed();
    const m = s.data();
    const access = m ? { roleIds: m.roleIds, permissions: m.permissions, technicianId: m.technicianId } : null;
    if (firstMembership === undefined) firstMembership = access;
    else if (!access) releaseAll('membership_removed');
    else if (!same(access, firstMembership)) releaseAll('role_changed');
  }, onError);

  return {
    demoId,

    async get(c, key) {
      refuseKeyOnly(c);
      return fromSnap(c, await getDoc(docRef(c, key)));
    },

    async list(c, w = {}) {
      const snap = await getDocs(toQuery(c, w));
      return snap.docs.map((d) => decode(c, d.data()));
    },

    async put(c, d) {
      const clean = validate(c, d);
      const ref = docRef(c, keyOf(c, clean), clean);
      const data = toFirestore(clean) as DocumentData;
      await write(() => setDoc(ref, data), async () => same(fromSnap(c, await getDoc(ref)), clean));
    },

    async remove(c, key) {
      refuseKeyOnly(c);
      await write(() => deleteDoc(docRef(c, key)), async () => !(await getDoc(docRef(c, key))).exists());
    },

    subscribe(c, w, onChange) {
      const q = toQuery(c, w);
      const listen = () => onSnapshot(q, (s) => guarded(onChange, () => s.docs.map((d) => decode(c, d.data()))), onError);
      // The messages rule reads the parent case on the server.
      return c === 'messages' ? afterOwnWrite(docRef('cases', caseIdOf(c, w)), listen) : track(listen());
    },

    subscribeDoc(c, key, onChange) {
      refuseKeyOnly(c);
      const ref = docRef(c, key);
      return afterOwnWrite(ref, () => onSnapshot(ref, (s) => guarded(onChange, () => fromSnap(c, s)), onError));
    },

    async approveCase(approval) {
      const { sharedCase: c, audit: a, image: img } = checkApproval(approval);
      const auditId = a.id;
      const caseRef = docRef('cases', c.id);
      // A technician may not read a case that does not exist yet (the rule reads its technicianId), so a
      // refused read means "not there"; a pending local write is served from the cache and stops a retry.
      const exists = await getDoc(caseRef).then((s) => s.exists(), (e) => {
        if (codeOf(e) === 'permission-denied') return false;
        throw e;
      });
      if (exists) return false;
      const batch = writeBatch(db);
      batch.set(caseRef, toFirestore(c) as DocumentData);
      batch.set(doc(db, `${base}/auditEvents/${auditId}`), toFirestore(a) as DocumentData);
      if (img) batch.set(doc(db, `${base}/cases/${c.id}/image/main`), toFirestore(img) as DocumentData);
      await write(() => batch.commit(), async () => (await getDoc(caseRef)).exists());
      return true;
    },

    async scheduleVisit(expected, visit, creating) {
      const clean = validate('visits', visit);
      const ref = docRef('workOrders', expected.id);
      await write(() => runTransaction(db, async tx => {
        const current = fromSnap('workOrders', await tx.get(ref));
        const last = current?.visitIds.at(-1);
        const previous = last ? fromSnap('visits', await tx.get(docRef('visits', last))) : null;
        const order = scheduledOrder(expected, current, clean, previous, creating);
        tx.set(ref, toFirestore(order) as DocumentData);
        tx.set(docRef('visits', clean.id), toFirestore(clean) as DocumentData);
      }), async () => same(fromSnap('visits', await getDoc(docRef('visits', clean.id))), clean));
    },

    async closeVisit(req) {
      const visit = fromSnap('visits', await getDoc(docRef('visits', req.visitId)));
      const workOrder = visit && fromSnap('workOrders', await getDoc(docRef('workOrders', visit.workOrderId)));
      const vanStock = visit
        ? (await getDocs(toQuery('partStock', { location: 'van', ownerId: visit.technicianId }))).docs.map((d) => decode('partStock', d.data()))
        : [];
      // A technician may not read a claim that does not exist yet, so a refused read means "not there".
      const claimExists = req.claimDraft
        ? await getDoc(docRef('claims', req.claimDraft.id)).then((s) => s.exists(), (e) => {
          if (codeOf(e) === 'permission-denied') return false;
          throw e;
        })
        : false;
      const plan = planCloseVisit(req, { visit, workOrder, vanStock, claimExists }, new Date().toISOString());
      if (!plan) return false;
      // A batch, not a transaction: it is atomic and queues offline. A stale van quantity fails the rules,
      // which check the decrease against the stored line.
      const batch = writeBatch(db);
      for (const line of plan.stock) {
        batch.set(docRef('partStock', line.id), { ...(toFirestore(line) as DocumentData), [CLOSED_BY]: plan.visit.id });
      }
      if (plan.claim) batch.set(docRef('claims', plan.claim.id), toFirestore(plan.claim) as DocumentData);
      batch.set(docRef('workOrders', plan.workOrder.id), toFirestore(plan.workOrder) as DocumentData);
      batch.set(docRef('visits', plan.visit.id), toFirestore(plan.visit) as DocumentData);
      const visitRef = docRef('visits', plan.visit.id);
      await write(() => batch.commit(), async () => fromSnap('visits', await getDoc(visitRef))?.status === 'completed');
      return true;
    },

    lastConfirmedSync(onChange) {
      syncListeners.add(onChange);
      onChange(synced);
      return () => void syncListeners.delete(onChange);
    },

    async getCaseImage(caseId) {
      const image = doc(db, `${base}/cases/${caseId}/image/main`);
      const s = await getDoc(image).catch(async (error) => {
        // Only a caller allowed to establish that the parent is missing can observe a missing image.
        if (codeOf(error) === 'permission-denied' && !(await getDoc(docRef('cases', caseId))).exists()) return null;
        throw error;
      });
      return s?.exists() ? parse(CaseImageSpec, fromFirestore(s.data()), 'image') : null;
    },

    watchStatus(onStatus) {
      statusListeners.add(onStatus);
      onStatus({ ...status });
      return () => statusListeners.delete(onStatus);
    },

    close() {
      stopMembership();
      releaseAll('closed');
    },
  };
}
