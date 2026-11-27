import {
  Bytes, Timestamp, collection, doc, getDoc, getDocs, onSnapshot, query, where as fsWhere, writeBatch,
  deleteDoc, setDoc, type DocumentData, type DocumentReference, type DocumentSnapshot, type Firestore,
  type Query,
} from 'firebase/firestore';
import { AuditEventSpec, CaseImageSpec, parse, type AuditEvent, type CaseImage, type SharedCase } from '../../domain';
import {
  COLLECTIONS, keyOf,
  type CollectionName, type DocOf, type Repository, type Unsubscribe, type Where,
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

export interface CaseApproval {
  sharedCase: SharedCase;
  /** Audit entry `{caseId}__approved` with action `payload.approved`, required by the rules in the same batch. */
  audit: AuditEvent;
  /** Masked JPEG; null when the technician approved without storing the image. */
  image: CaseImage | null;
}

export interface FirestoreRepository extends Repository {
  /**
   * Writes an approved case, its audit entry and its masked image in one batch.
   * Calling it again for a case that already exists (including one still waiting to sync) writes nothing
   * and resolves to `false`, so a retry never duplicates the case.
   */
  approveCase(approval: CaseApproval): Promise<boolean>;
  /** The masked image of one case, fetched only when its details are opened; lists never read it. */
  getCaseImage(caseId: string): Promise<CaseImage | null>;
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

  const setStatus = (patch: Partial<ConnectionStatus>) => {
    const next = { ...status, ...patch };
    if (same(next, status)) return;
    status = next;
    for (const l of [...statusListeners]) l({ ...status });
  };

  const validate = <C extends CollectionName>(c: C, d: unknown): DocOf<C> => parse(COLLECTIONS[c].spec, d, c) as DocOf<C>;
  const fromSnap = <C extends CollectionName>(c: C, s: DocumentSnapshot) =>
    s.exists() ? validate(c, fromFirestore(s.data())) : null;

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
    } catch (e) {
      if (codeOf(e) !== 'permission-denied' || !(await alreadyApplied().catch(() => false))) throw e;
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
      return snap.docs.map((d) => validate(c, fromFirestore(d.data())));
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
      return track(onSnapshot(q, (s) => guarded(onChange, () => s.docs.map((d) => validate(c, fromFirestore(d.data())))), onError));
    },

    subscribeDoc(c, key, onChange) {
      refuseKeyOnly(c);
      return track(onSnapshot(docRef(c, key), (s) => guarded(onChange, () => fromSnap(c, s)), onError));
    },

    async approveCase({ sharedCase, audit, image }) {
      const c = validate('cases', sharedCase);
      const a = parse(AuditEventSpec, audit, 'audit');
      const img = image && parse(CaseImageSpec, image, 'image');
      const auditId = `${c.id}__approved`;
      if (a.id !== auditId || a.action !== 'payload.approved' || a.target.kind !== 'case' || a.target.id !== c.id) {
        throw new Error(`audit entry must be ${auditId} for payload.approved of case ${c.id}`);
      }
      if (c.payload.imageStored !== (img !== null) || (img && img.sha256 !== c.payload.imageSha256)) {
        throw new Error('image does not match the approved payload');
      }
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

    async getCaseImage(caseId) {
      const s = await getDoc(doc(db, `${base}/cases/${caseId}/image/main`));
      return s.exists() ? parse(CaseImageSpec, fromFirestore(s.data()), 'image') : null;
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
