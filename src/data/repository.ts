/**
 * One data interface for both sides (technician and network) and every adapter (memory, Firestore).
 * Screens depend on this file only, never on an adapter.
 */
import {
  AuditEventSpec, CaseImageSpec, CompanySpec, DevicePackSpec, DeviceSpec, DocLibraryEntrySpec, FieldActionSpec, MembershipSpec,
  MessageSpec, NetworkSpec, PartShipmentSpec, PartStockSpec, RoleSpec, SharedCaseSpec, StopRuleSpec, TechnicianSpec,
  VisitSpec, WarrantyClaimSpec, WorkOrderSpec, parse, type AuditEvent, type CaseImage, type Infer, type SharedCase,
  type Spec,
} from '../domain';

/**
 * Collections of a demo sandbox (`demos/{demoId}/<name>` in Firestore) and the field that keys each document.
 * `messages` is a subcollection of `cases` in Firestore; here it is flat and filtered by `caseId`.
 * Case images are not in this map: they are written once with the case by the export flow.
 */
export const COLLECTIONS = {
  networks: { spec: NetworkSpec, key: 'id' },
  companies: { spec: CompanySpec, key: 'id' },
  technicians: { spec: TechnicianSpec, key: 'id' },
  devices: { spec: DeviceSpec, key: 'id' },
  workOrders: { spec: WorkOrderSpec, key: 'id' },
  visits: { spec: VisitSpec, key: 'id' },
  cases: { spec: SharedCaseSpec, key: 'id' },
  messages: { spec: MessageSpec, key: 'id' },
  claims: { spec: WarrantyClaimSpec, key: 'id' },
  partStock: { spec: PartStockSpec, key: 'id' },
  partShipments: { spec: PartShipmentSpec, key: 'id' },
  devicePacks: { spec: DevicePackSpec, key: 'id' },
  fieldActions: { spec: FieldActionSpec, key: 'id' },
  stopRules: { spec: StopRuleSpec, key: 'id' },
  docLibrary: { spec: DocLibraryEntrySpec, key: 'id' },
  auditEvents: { spec: AuditEventSpec, key: 'id' },
  roles: { spec: RoleSpec, key: 'id' },
  memberships: { spec: MembershipSpec, key: 'uid' },
} as const satisfies Record<string, { spec: Spec; key: string }>;

export type CollectionName = keyof typeof COLLECTIONS;
export type DocOf<C extends CollectionName> = Infer<(typeof COLLECTIONS)[C]['spec']>;

type Scalar = string | number | boolean | null;
type ScalarKeys<T> = { [K in keyof T]: T[K] extends Scalar ? K : never }[keyof T];
/** Equality filter on scalar fields; every given field must match. Maps to Firestore `where('==')`. */
export type Where<C extends CollectionName> = Partial<Pick<DocOf<C>, ScalarKeys<DocOf<C>>>>;

export type Unsubscribe = () => void;

/** Initial content of a sandbox: documents per collection. Missing collections start empty. */
export type DemoSeed = { [C in CollectionName]?: DocOf<C>[] };

export interface CaseApproval {
  sharedCase: SharedCase;
  /** Audit entry `{caseId}__approved` with action `payload.approved`, written together with the case. */
  audit: AuditEvent;
  /** Masked JPEG; null when the technician approved without storing the image. */
  image: CaseImage | null;
}

/**
 * Validates an approval the same way for every adapter: the audit entry belongs to this case and the image
 * is the one the approved payload names. Throws otherwise.
 */
export function checkApproval({ sharedCase, audit, image }: CaseApproval): CaseApproval {
  const c = parse(SharedCaseSpec, sharedCase, 'cases');
  const a = parse(AuditEventSpec, audit, 'audit');
  const img = image && parse(CaseImageSpec, image, 'image');
  const auditId = `${c.id}__approved`;
  if (a.id !== auditId || a.action !== 'payload.approved' || a.target.kind !== 'case' || a.target.id !== c.id) {
    throw new Error(`audit entry must be ${auditId} for payload.approved of case ${c.id}`);
  }
  if (c.payload.imageStored !== (img !== null) || (img && img.sha256 !== c.payload.imageSha256)) {
    throw new Error('image does not match the approved payload');
  }
  return { sharedCase: c, audit: a, image: img };
}

/**
 * Reads, writes and live subscriptions for one demo sandbox.
 *
 * Guarantees for every adapter:
 * - `put` validates the document against its domain spec and rejects unknown fields
 *   ({@link import('../domain').DomainValidationError}); it replaces the whole document.
 * - Returned documents are copies: mutating them does not change the store.
 * - `subscribe` calls `onChange` once with the current matches (possibly an empty array),
 *   then after every change that affects the result, including changes made in another tab
 *   of the same sandbox. Changes in another sandbox never notify.
 * - After the returned {@link Unsubscribe} runs, `onChange` is not called again; calling it twice is a no-op.
 */
export interface Repository {
  readonly demoId: string;
  get<C extends CollectionName>(collection: C, key: string): Promise<DocOf<C> | null>;
  list<C extends CollectionName>(collection: C, where?: Where<C>): Promise<DocOf<C>[]>;
  put<C extends CollectionName>(collection: C, doc: DocOf<C>): Promise<void>;
  remove(collection: CollectionName, key: string): Promise<void>;
  subscribe<C extends CollectionName>(collection: C, where: Where<C>, onChange: (docs: DocOf<C>[]) => void): Unsubscribe;
  subscribeDoc<C extends CollectionName>(collection: C, key: string, onChange: (doc: DocOf<C> | null) => void): Unsubscribe;
  /**
   * Writes an approved case, its audit entry and its masked image together.
   * Calling it again for a case that already exists writes nothing and resolves to `false`, so a retry never
   * duplicates the case.
   */
  approveCase(approval: CaseApproval): Promise<boolean>;
  /** The masked image of one case, fetched only when its details are opened; lists never read it. */
  getCaseImage(caseId: string): Promise<CaseImage | null>;
}

export function keyOf<C extends CollectionName>(collection: C, doc: DocOf<C>): string {
  return (doc as Record<string, unknown>)[COLLECTIONS[collection].key] as string;
}

export function matches<C extends CollectionName>(doc: DocOf<C>, where: Where<C>): boolean {
  const d = doc as Record<string, unknown>;
  return Object.entries(where).every(([k, v]) => v === undefined || d[k] === v);
}
