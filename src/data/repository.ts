/**
 * One data interface for both sides (technician and network) and every adapter (memory, Firestore).
 * Screens depend on this file only, never on an adapter.
 */
import {
  AuditEventSpec, CaseImageSpec, CompanySpec, DevicePackSpec, DeviceSpec, DocLibraryEntrySpec, FieldActionSpec, MembershipSpec,
  MessageSpec, NetworkSpec, PartShipmentSpec, PartStockSpec, RoleSpec, SharedCaseSpec, StopRuleSpec, TechnicianSpec,
  VisitSpec, WarrantyClaimSpec, WorkOrderSpec, parse, type AuditEvent, type CaseImage, type Infer, type PartStock,
  type SharedCase, type SiteContact, type Spec, type Visit, type VisitOutcome, type WarrantyClaim, type WorkOrder,
  type WorkOrderStatus,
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
  if (Boolean(c.visitId) !== Boolean(c.workOrderId) || (!c.visitId && c.payload.site !== null)) {
    throw new Error('An independent case must omit both assignment references and the customer site.');
  }
  const auditId = `${c.id}__approved`;
  if (a.id !== auditId || a.action !== 'payload.approved' || a.target.kind !== 'case' || a.target.id !== c.id) {
    throw new Error(`audit entry must be ${auditId} for payload.approved of case ${c.id}`);
  }
  if (c.payload.imageStored !== (img !== null) || (img && img.sha256 !== c.payload.imageSha256)) {
    throw new Error('image does not match the approved payload');
  }
  return { sharedCase: c, audit: a, image: img };
}

export function scheduledOrder(expected: WorkOrder, current: WorkOrder | null, visit: Visit, previous: Visit | null, creating: boolean): WorkOrder {
  if (creating ? current !== null : !current || current.status !== expected.status ||
    current.visitIds.length !== expected.visitIds.length || current.visitIds.some((id, i) => id !== expected.visitIds[i])) {
    throw new Error('The work order has changed.');
  }
  const order = current ?? expected;
  if (order.visitIds.length && (!previous || !['completed', 'cancelled'].includes(previous.status))) {
    throw new Error('The current visit is still open.');
  }
  if (visit.sequence !== (previous?.sequence ?? 0) + 1 || visit.workOrderId !== order.id) throw new Error('Invalid visit sequence.');
  return parse(WorkOrderSpec, { ...order, status: 'scheduled', assignedTechnicianId: visit.technicianId, visitIds: [...order.visitIds, visit.id] }, 'workOrders');
}

export interface CloseVisitRequest {
  visitId: string;
  outcome: VisitOutcome;
  /** Lines of the same part and location are summed; `van` lines come off the technician's own van stock. */
  partsUsed: Visit['partsUsed'];
  /** `site` is changed only when given. */
  workOrderUpdate: { status: WorkOrderStatus; site?: SiteContact | null };
  /** Written as a draft claim of this visit's work order; an existing claim with the same id is not overwritten. */
  claimDraft?: WarrantyClaim | null;
}

/** The documents one visit close writes; `null` when the visit is already completed. */
export interface CloseVisitPlan {
  visit: Visit;
  workOrder: WorkOrder;
  stock: PartStock[];
  claim: WarrantyClaim | null;
}

/** What {@link planCloseVisit} reads before it plans; documents are as stored now. */
export interface CloseVisitState {
  visit: Visit | null;
  workOrder: WorkOrder | null;
  /** Van stock lines of the visit's technician. */
  vanStock: PartStock[];
  claimExists: boolean;
}

/**
 * Plans a visit close the same way for every adapter. The visit's own status is the idempotency key:
 * a completed visit plans nothing, so a retried close never takes parts off the van twice.
 * Throws when the visit is cancelled, the claim does not belong to the work order, a van part has no
 * stock line or the van would go below zero.
 */
export function planCloseVisit(req: CloseVisitRequest, state: CloseVisitState, now: string): CloseVisitPlan | null {
  const { visit, workOrder } = state;
  if (!visit) throw new Error(`visit ${req.visitId} not found`);
  if (visit.status === 'completed') return null;
  if (visit.status === 'cancelled') throw new Error(`visit ${visit.id} is cancelled`);
  if (!workOrder || workOrder.id !== visit.workOrderId) throw new Error(`work order ${visit.workOrderId} not found`);

  const used = new Map<string, Visit['partsUsed'][number]>();
  for (const line of req.partsUsed) {
    const key = `${line.from}:${line.partNumber}`;
    const prev = used.get(key);
    used.set(key, { ...line, qty: (prev?.qty ?? 0) + line.qty });
  }
  const partsUsed = [...used.values()];

  const stock = partsUsed.filter((l) => l.from === 'van').map((l) => {
    const line = state.vanStock.find((s) => s.partNumber === l.partNumber && s.location === 'van' && s.ownerId === visit.technicianId);
    if (!line) throw new Error(`no van stock of ${l.partNumber} for ${visit.technicianId}`);
    if (line.qty < l.qty) throw new Error(`van stock of ${l.partNumber} is ${line.qty}, ${l.qty} used`);
    return parse(PartStockSpec, { ...line, qty: line.qty - l.qty, updatedAt: now }, 'partStock');
  });

  const draft = req.claimDraft ? parse(WarrantyClaimSpec, req.claimDraft, 'claim') : null;
  if (draft && (draft.status !== 'draft' || draft.workOrderId !== workOrder.id || draft.technicianId !== visit.technicianId)) {
    throw new Error(`claim ${draft.id} must be a draft of work order ${workOrder.id} by ${visit.technicianId}`);
  }

  return {
    visit: parse(VisitSpec, { ...visit, status: 'completed', completedAt: now, outcome: req.outcome, partsUsed }, 'visits'),
    workOrder: parse(WorkOrderSpec, {
      ...workOrder,
      status: req.workOrderUpdate.status,
      ...(req.workOrderUpdate.site !== undefined ? { site: req.workOrderUpdate.site } : {}),
      visitIds: workOrder.visitIds.includes(visit.id) ? workOrder.visitIds : [...workOrder.visitIds, visit.id],
      claimId: draft?.id ?? workOrder.claimId,
    }, 'workOrders'),
    stock,
    claim: draft && !state.claimExists ? draft : null,
  };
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
  scheduleVisit(expected: WorkOrder, visit: Visit, creating: boolean): Promise<void>;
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
  /**
   * Completes a visit, takes its van parts off the technician's van, updates the work order and writes the
   * optional claim draft, all or nothing (see {@link planCloseVisit}). Resolves to `false`, writing nothing,
   * when the visit is already completed.
   */
  closeVisit(req: CloseVisitRequest): Promise<boolean>;
  /**
   * Calls `onChange` now and whenever it changes with the ISO time of the last data the server confirmed for
   * this device, or `null` before any. The memory adapter has no server and reports its last change.
   */
  lastConfirmedSync(onChange: (at: string | null) => void): Unsubscribe;
}

export function keyOf<C extends CollectionName>(collection: C, doc: DocOf<C>): string {
  return (doc as Record<string, unknown>)[COLLECTIONS[collection].key] as string;
}

export function matches<C extends CollectionName>(doc: DocOf<C>, where: Where<C>): boolean {
  const d = doc as Record<string, unknown>;
  return Object.entries(where).every(([k, v]) => v === undefined || d[k] === v);
}
