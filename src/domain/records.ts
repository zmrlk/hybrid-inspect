/**
 * Specs of everything shared with the network (privacy class S in `kontrakt-domeny.md`).
 * Device-only data (raw photo, note, masks, customers) has no spec here: see `local.ts`.
 */
import {
  FINDING_KINDS, GRID_CELLS, PHOTO_CHECKS, SEVERITIES, WARRANTY_STATUSES,
} from '../lib/contracts';
import {
  arr, bool, bytes, id, int, isoDate, isoDay, nullable, num, obj, oneOf, partialRecordOf, recordOf, str,
  type Infer,
} from './spec';
import {
  AUDIT_ACTIONS, AUDIT_TARGETS, AUTHORIZATION_LEVELS, CERTIFICATION_KINDS, CLAIM_STATUSES, DECISION_KINDS,
  DEVICE_FAMILIES, DOC_KINDS, DOC_SOURCES, DOC_STATUSES, EVIDENCE_KINDS, FIELD_ACTION_STATUSES, METRIC_KINDS,
  METRIC_UNITS, PART_LOCATIONS, PERMISSIONS, QUALIFICATION_GRADES, QUALIFICATION_KINDS, ROLE_IDS, SHIPMENT_STATUSES,
  SIDES, VISIT_OUTCOMES, VISIT_STATUSES, WORK_ORDER_STATUSES,
} from './vocab';

const actor = obj({ role: oneOf(ROLE_IDS), id: id() });

// ---- Building blocks shared with the existing inspection contract (src/lib/contracts.ts).

export const ServiceCardSpec = obj({
  equipment: nullable(str()), serialNumber: nullable(str()), symptom: nullable(str()),
  workDone: nullable(str()), nextStep: nullable(str()), severity: nullable(oneOf(SEVERITIES)),
});
export const PartLineSpec = obj({ partNumber: str(1), name: str(1), inStock: num(0), priceEur: num(0) });
export const WarrantyVerdictSpec = obj({
  status: oneOf(WARRANTY_STATUSES), reason: str(), pdfPage: nullable(int(1)), quote: nullable(str()),
  parts: arr(PartLineSpec), repairSteps: arr(str()), missingEvidence: arr(str()),
});

// ---- Value objects.

/** Address and contact the network needs for the visit; shared openly and approved separately. */
export const SiteContactSpec = obj({
  addressLine: str(1), postalCode: str(1), city: str(1),
  contactName: nullable(str()), contactPhone: nullable(str()), accessNotes: nullable(str()),
});

export const CertificationSpec = obj({
  kind: oneOf(CERTIFICATION_KINDS), grade: nullable(oneOf(QUALIFICATION_GRADES)), scope: nullable(str()),
  number: str(1), validUntil: nullable(isoDay()), verifiedBy: nullable(obj({ id: id(), at: isoDate() })),
});

export const AuthorizationSpec = obj({
  manufacturer: str(1), family: oneOf(DEVICE_FAMILIES), level: oneOf(AUTHORIZATION_LEVELS),
  validUntil: nullable(isoDay()), grantedBy: id(),
});

/** `pdfPage` is 1-based; `quote` is verbatim text from the document. */
export const DocCitationSpec = obj({
  docId: nullable(id()), url: str(1), source: oneOf(DOC_SOURCES), pdfPage: nullable(int(1)), quote: str(1),
});

/**
 * Answer grounded in manufacturer documents. When `searchEntryPoint` is set the answer is a
 * Google Search grounded result and the UI must render it as Google requires.
 */
export const DocAnswerSpec = obj({
  question: str(1), answer: str(), citations: arr(DocCitationSpec), outsideLibrary: bool(),
  searchEntryPoint: nullable(obj({ renderedContent: str() })), webSearchQueries: arr(str()),
  urlsRead: arr(obj({ url: str(1), status: str() })),
  origin: oneOf(['on_device', 'in_cloud', 'manual', 'demo_fixture'] as const), ms: num(0), bytesSent: num(0),
});

/** What the technician approved; the image bytes live in `CaseImage`, not here. */
export const ApprovedPayloadRecordSpec = obj({
  version: str(1), card: ServiceCardSpec, imageSha256: str(64), approvedAt: isoDate(),
  privacyCheck: oneOf(['model_clean', 'technician_confirmed'] as const),
  imageStored: bool(), maskCount: int(0), site: nullable(SiteContactSpec),
  device: obj({ model: nullable(str()), serialNumber: nullable(str()) }),
});

export const ServiceDecisionSpec = obj({
  kind: oneOf(DECISION_KINDS), fieldActionId: nullable(id()), stopRuleIds: arr(id()), summary: str(1),
  safetyFirst: arr(str()), requiredQualifications: arr(oneOf(QUALIFICATION_KINDS)), qualified: bool(),
  steps: arr(str()), docAnswer: DocAnswerSpec, warranty: WarrantyVerdictSpec,
  partsAvailability: arr(obj({ partNumber: str(1), name: str(1), inVan: int(0), inWarehouse: int(0) })),
  missingEvidence: arr(oneOf(EVIDENCE_KINDS)),
  origin: oneOf(['on_device', 'in_cloud', 'manual', 'demo_fixture'] as const), ms: num(0), bytesSent: num(0),
  decidedAt: isoDate(), offline: bool(),
}, ['offline']);

/** Completeness and terms check of a claim: advice for the warranty officer, not the decision. */
export const ClaimCheckSpec = obj({
  complete: bool(), missing: arr(oneOf(EVIDENCE_KINDS)),
  suggestedStatus: oneOf(['accepted', 'rejected', 'unjustified', 'needs_info'] as const),
  clause: nullable(obj({ pdfPage: int(1), quote: str(1) })), userActionOrExclusion: nullable(str()),
  origin: oneOf(['on_device', 'in_cloud', 'manual', 'demo_fixture'] as const), ms: num(0), bytesSent: num(0),
});

export const StopConditionSpec = obj({
  symptomKeywords: arr(str(1)), errorCodes: arr(str(1)), severityAtLeast: nullable(oneOf(SEVERITIES)),
});

// ---- Documents (one Firestore collection each, under demos/{demoId}/).

export const DemoSpec = obj({ id: id(), ownerUid: str(1), createdAt: isoDate(), expiresAt: isoDate(), seedVersion: str(1) });

export const NetworkSpec = obj({
  id: id(), name: str(1), manufacturer: str(1), claimDeadlineHours: int(1),
  serviceIntervalMonths: nullable(int(1)), packIds: arr(id()),
});

export const CompanySpec = obj({ id: id(), name: str(1), networkIds: arr(id()), ownerTechnicianId: id() });

export const TechnicianSpec = obj({
  id: id(), networkId: id(), companyId: id(), displayName: str(1),
  authorizations: arr(AuthorizationSpec), certifications: arr(CertificationSpec),
  vanStockId: nullable(id()), uids: arr(str(1)),
});

export const DeviceSpec = obj({
  id: id(), networkId: id(), packId: id(), family: oneOf(DEVICE_FAMILIES), model: str(1), serialNumber: str(1),
  serialOnWarrantyCard: nullable(str()), purchaseDate: nullable(isoDay()), commissionedAt: nullable(isoDay()),
  commissioningRecord: bool(),
  serviceHistory: arr(obj({ date: isoDay(), kind: oneOf(['commissioning', 'service', 'repair'] as const), visitId: nullable(id()) })),
  warrantyUntil: nullable(isoDay()),
});

export const WorkOrderSpec = obj({
  id: id(), networkId: id(), deviceId: id(), status: oneOf(WORK_ORDER_STATUSES),
  priority: oneOf(['normal', 'urgent'] as const), reportedSymptom: str(1), failureAt: nullable(isoDate()),
  reportedAt: isoDate(), site: nullable(SiteContactSpec), assignedTechnicianId: nullable(id()),
  visitIds: arr(id()), claimId: nullable(id()), createdBy: actor,
});

export const VisitSpec = obj({
  id: id(), workOrderId: id(), technicianId: id(), sequence: int(1), status: oneOf(VISIT_STATUSES),
  plannedStart: isoDate(), arrivedAt: nullable(isoDate()), completedAt: nullable(isoDate()),
  outcome: nullable(oneOf(VISIT_OUTCOMES)),
  partsUsed: arr(obj({ partNumber: str(1), qty: int(1), from: oneOf(PART_LOCATIONS) })),
  caseIds: arr(id()),
});

/** The approved, shared part of a case: the only form a case takes outside the technician's device. */
export const SharedCaseSpec = obj({
  id: id(), visitId: nullable(id()), workOrderId: nullable(id()), deviceId: id(), technicianId: id(),
  payload: ApprovedPayloadRecordSpec, decision: nullable(ServiceDecisionSpec), claimId: nullable(id()),
  privacyStats: obj({
    bytesKeptOnDevice: int(0), bytesSent: int(0), masksApplied: int(0),
    findingsByKind: partialRecordOf(FINDING_KINDS, int(0)),
  }),
  createdAt: isoDate(),
});

/** Masked JPEG, max 1280 px on the longer side and about 700 KiB (Firestore documents cap at 1 MiB). */
export const CaseImageSpec = obj({ jpeg: bytes(), width: int(1), height: int(1), sha256: str(64) });
export const CASE_IMAGE_MAX_SIDE = 1280;
export const CASE_IMAGE_MAX_BYTES = 700 * 1024;

const evidenceEntry = obj({ present: bool(), caseId: nullable(id()), note: nullable(str()) });

export const WarrantyClaimSpec = obj({
  id: id(), networkId: id(), workOrderId: id(), deviceId: id(), technicianId: id(), caseIds: arr(id()),
  status: oneOf(CLAIM_STATUSES), failureAt: nullable(isoDate()), reportedAt: nullable(isoDate()),
  evidence: recordOf(EVIDENCE_KINDS, evidenceEntry),
  failedPartKept: nullable(obj({ partNumber: str(1), keptAt: oneOf(['van', 'site', 'returned'] as const) })),
  check: nullable(ClaimCheckSpec),
  decision: nullable(obj({
    status: oneOf(['accepted', 'rejected', 'unjustified'] as const), reason: str(1), pdfPage: nullable(int(1)),
    quote: nullable(str()), decidedBy: id(), decidedAt: isoDate(),
  })),
  infoRequests: arr(obj({ missing: arr(oneOf(EVIDENCE_KINDS)), message: str(1), at: isoDate(), by: id() })),
  history: arr(obj({ status: oneOf(CLAIM_STATUSES), at: isoDate(), by: actor })),
});

export const PartStockSpec = obj({
  id: id(), networkId: id(), location: oneOf(PART_LOCATIONS), ownerId: id(), partNumber: str(1), name: str(1),
  qty: int(0), priceEur: num(0), fits: arr(str(1)), updatedAt: isoDate(),
});

export const PartShipmentSpec = obj({
  id: id(), networkId: id(), caseId: id(), workOrderId: id(), partNumber: str(1), qty: int(1),
  fromStockId: id(), toTechnicianId: id(), status: oneOf(SHIPMENT_STATUSES), createdAt: isoDate(), updatedAt: isoDate(),
});

export const DevicePackSpec = obj({
  id: id(), family: oneOf(DEVICE_FAMILIES), manufacturer: str(1), models: arr(str(1), 1),
  serialPattern: nullable(str(1)), docIds: arr(id()), claimDeadlineHours: int(1),
  serviceIntervalMonths: nullable(int(1)), version: str(1),
});

/**
 * A device reading the action is judged by: it holds after a successful repair, and a reading that
 * breaks it supports the action in diagnosis. `reading` is a key of the device profile's readings.
 */
export const FieldActionThresholdSpec = obj({
  reading: str(1), op: oneOf(['lt', 'gt'] as const), value: num(), unit: nullable(str(1)),
  source: obj({ pdfPage: int(1), quote: str(1) }),
});

export const FieldActionSpec = obj({
  id: id(), displayCode: str(0, 16), packId: id(), title: str(1), steps: arr(str(1)), safety: arr(str(1)),
  requiredQualifications: arr(oneOf(QUALIFICATION_KINDS)), minAuthorization: oneOf(AUTHORIZATION_LEVELS),
  voidsWarranty: bool(), parts: arr(obj({ partNumber: str(1), qty: int(1) })), source: DocCitationSpec,
  filterBy: obj({ manufacturer: str(1), family: oneOf(DEVICE_FAMILIES) }),
  status: oneOf(FIELD_ACTION_STATUSES),
  draftedBy: obj({ origin: oneOf(['on_device', 'in_cloud', 'manual', 'demo_fixture'] as const), at: isoDate() }),
  approvedBy: nullable(obj({ engineerId: id(), at: isoDate() })), withdrawnReason: nullable(str()),
  thresholds: arr(FieldActionThresholdSpec),
}, ['displayCode', 'thresholds']);

export const StopRuleSpec = obj({
  id: id(), displayCode: str(0, 16), packId: id(), title: str(1), when: StopConditionSpec, message: str(1),
  decision: oneOf(['escalate', 'file_warranty_claim', 'stop'] as const),
  source: obj({ pdfPage: int(1), quote: str(1) }),
}, ['displayCode']);

export const MessageSpec = obj({
  id: id(), caseId: id(), from: actor, text: str(1),
  draftOrigin: nullable(oneOf(['on_device', 'in_cloud', 'manual', 'demo_fixture'] as const)), at: isoDate(),
  kind: oneOf(['text', 'status', 'info_request'] as const),
});

export const DocLibraryEntrySpec = obj({
  id: id(), networkId: id(), manufacturer: str(1), models: arr(str(1)), kind: oneOf(DOC_KINDS), title: str(1),
  url: str(1), language: str(2), version: nullable(str()), source: oneOf(DOC_SOURCES), status: oneOf(DOC_STATUSES),
  proposedBy: obj({ role: oneOf(ROLE_IDS), id: id(), at: isoDate() }),
  verifiedBy: nullable(obj({ id: id(), at: isoDate() })), pages: nullable(int(1)),
});

/** A role document: the permission matrix is data, read by the UI and by Firestore rules. */
export const RoleSpec = obj({ id: oneOf(ROLE_IDS), side: oneOf(SIDES), label: str(1), permissions: arr(oneOf(PERMISSIONS)) });

/**
 * One person's membership in a demo sandbox. `permissions` is expanded from the roles when the
 * membership is granted, because Firestore rules cannot join role documents cheaply.
 * `sides` has both values for the sandbox owner, who switches between the two views.
 */
export const MembershipSpec = obj({
  uid: str(1), sides: arr(oneOf(SIDES), 1), roleIds: arr(oneOf(ROLE_IDS), 1), permissions: arr(oneOf(PERMISSIONS)),
  technicianId: nullable(id()), companyId: nullable(id()), networkId: id(), grantedBy: nullable(str(1)),
  grantedAt: isoDate(), joinCode: nullable(str(10)),
});

export const JoinCodeSpec = obj({
  roleIds: arr(oneOf(ROLE_IDS), 1), technicianId: nullable(id()), expiresAt: isoDate(), createdBy: str(1),
});

export const AuditEventSpec = obj({
  id: id(), networkId: id(), action: oneOf(AUDIT_ACTIONS),
  actor: obj({ uid: str(1), roleIds: arr(oneOf(ROLE_IDS), 1), technicianId: nullable(id()) }),
  target: obj({ kind: oneOf(AUDIT_TARGETS), id: id() }), at: isoDate(), summary: str(1),
  before: nullable(str()), after: nullable(str()),
});

/** Computed on the fly from sandbox documents; not stored. */
export const MetricSpec = obj({
  id: id(), networkId: id(), kind: oneOf(METRIC_KINDS), period: obj({ from: isoDay(), to: isoDay() }),
  value: num(), unit: oneOf(METRIC_UNITS), computedAt: isoDate(),
});

// ---- Types.

export type ServiceCardRecord = Infer<typeof ServiceCardSpec>;
export type SiteContact = Infer<typeof SiteContactSpec>;
export type Certification = Infer<typeof CertificationSpec>;
export type Authorization = Infer<typeof AuthorizationSpec>;
export type DocCitation = Infer<typeof DocCitationSpec>;
export type DocAnswer = Infer<typeof DocAnswerSpec>;
export type ApprovedPayloadRecord = Infer<typeof ApprovedPayloadRecordSpec>;
export type ServiceDecision = Infer<typeof ServiceDecisionSpec>;
export type ClaimCheck = Infer<typeof ClaimCheckSpec>;
export type StopCondition = Infer<typeof StopConditionSpec>;
export type Demo = Infer<typeof DemoSpec>;
export type Network = Infer<typeof NetworkSpec>;
export type Company = Infer<typeof CompanySpec>;
export type Technician = Infer<typeof TechnicianSpec>;
export type Device = Infer<typeof DeviceSpec>;
export type WorkOrder = Infer<typeof WorkOrderSpec>;
export type Visit = Infer<typeof VisitSpec>;
export type SharedCase = Infer<typeof SharedCaseSpec>;
export type CaseImage = Infer<typeof CaseImageSpec>;
export type WarrantyClaim = Infer<typeof WarrantyClaimSpec>;
export type PartStock = Infer<typeof PartStockSpec>;
export type PartShipment = Infer<typeof PartShipmentSpec>;
export type DevicePack = Infer<typeof DevicePackSpec>;
export type FieldAction = Infer<typeof FieldActionSpec>;
export type FieldActionThreshold = Infer<typeof FieldActionThresholdSpec>;
export type StopRule = Infer<typeof StopRuleSpec>;
export type Message = Infer<typeof MessageSpec>;
export type DocLibraryEntry = Infer<typeof DocLibraryEntrySpec>;
export type Role = Infer<typeof RoleSpec>;
export type Membership = Infer<typeof MembershipSpec>;
export type JoinCode = Infer<typeof JoinCodeSpec>;
export type AuditEvent = Infer<typeof AuditEventSpec>;
export type Metric = Infer<typeof MetricSpec>;

/** Every spec that gets a JSON Schema file in `contracts/schemas/`. */
export const RECORD_SPECS = {
  Demo: DemoSpec, Network: NetworkSpec, Company: CompanySpec, Technician: TechnicianSpec, Device: DeviceSpec,
  WorkOrder: WorkOrderSpec, Visit: VisitSpec, SharedCase: SharedCaseSpec, CaseImage: CaseImageSpec,
  WarrantyClaim: WarrantyClaimSpec, PartStock: PartStockSpec, PartShipment: PartShipmentSpec,
  DevicePack: DevicePackSpec, FieldAction: FieldActionSpec, StopRule: StopRuleSpec, Message: MessageSpec,
  DocLibraryEntry: DocLibraryEntrySpec, Role: RoleSpec, Membership: MembershipSpec, JoinCode: JoinCodeSpec,
  AuditEvent: AuditEventSpec, Metric: MetricSpec,
  ServiceDecision: ServiceDecisionSpec, DocAnswer: DocAnswerSpec, SiteContact: SiteContactSpec,
} as const;
export type RecordName = keyof typeof RECORD_SPECS;

// Compile-time proof that the specs match the existing inspection contract in both directions.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const sameCard: Same<ServiceCardRecord, import('../lib/contracts').ServiceCard> = true;
const sameVerdict: Same<Infer<typeof WarrantyVerdictSpec>, import('../lib/contracts').WarrantyVerdict> = true;
void sameCard;
void sameVerdict;
