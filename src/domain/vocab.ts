/** Closed vocabularies of the RedactBay domain. Product decisions live in `kontrakt-domeny.md`. */

export const SIDES = ['technician', 'network'] as const;
export type Side = (typeof SIDES)[number];

export const DEVICE_FAMILIES = ['heat_pump', 'espresso_machine', 'industrial_pump', 'washing_machine'] as const;
export type DeviceFamily = (typeof DEVICE_FAMILIES)[number];

/** Manufacturer authorization of a partner, per device family. */
export const AUTHORIZATION_LEVELS = ['installer', 'installer_commissioning', 'installer_service', 'service'] as const;
export type AuthorizationLevel = (typeof AUTHORIZATION_LEVELS)[number];

/** What a person may legally do: gas, F-gas, electrical and energy permits. */
export const QUALIFICATION_KINDS = ['gas', 'f_gas', 'electrical', 'energy'] as const;
export type QualificationKind = (typeof QUALIFICATION_KINDS)[number];
export const CERTIFICATION_KINDS = [...QUALIFICATION_KINDS, 'manufacturer_training'] as const;
export type CertificationKind = (typeof CERTIFICATION_KINDS)[number];
/** E = operation, D = supervision; null where the permit has no grade (F-gas, training). */
export const QUALIFICATION_GRADES = ['E', 'D'] as const;

export const WORK_ORDER_STATUSES = ['open', 'scheduled', 'in_progress', 'second_visit_needed', 'resolved', 'closed', 'cancelled'] as const;
export type WorkOrderStatus = (typeof WORK_ORDER_STATUSES)[number];
export const VISIT_STATUSES = ['planned', 'on_site', 'completed', 'cancelled'] as const;
export type VisitStatus = (typeof VISIT_STATUSES)[number];
export const VISIT_OUTCOMES = ['fixed', 'parts_needed', 'escalated', 'not_covered_quoted', 'customer_action', 'no_access'] as const;
export type VisitOutcome = (typeof VISIT_OUTCOMES)[number];

export const DECISION_KINDS = ['fix_on_site', 'file_warranty_claim', 'escalate', 'collect_evidence', 'stop'] as const;
export type DecisionKind = (typeof DECISION_KINDS)[number];

export const CLAIM_STATUSES = ['draft', 'submitted', 'needs_info', 'accepted', 'rejected', 'unjustified'] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];
/** Evidence a manufacturer asks for before it pays a warranty repair. */
export const EVIDENCE_KINDS = [
  'nameplate_photo', 'serial_matches_card', 'commissioning_record', 'service_in_time',
  'reported_within_deadline', 'failed_part_kept', 'failure_description', 'purchase_proof',
] as const;
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];

export const FIELD_ACTION_STATUSES = ['ai_draft', 'approved', 'withdrawn'] as const;
export type FieldActionStatus = (typeof FIELD_ACTION_STATUSES)[number];
export const PART_LOCATIONS = ['warehouse', 'van'] as const;
export type PartLocation = (typeof PART_LOCATIONS)[number];
export const SHIPMENT_STATUSES = ['requested', 'shipped', 'delivered', 'cancelled'] as const;
export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];

export const DOC_KINDS = ['manual', 'warranty_terms', 'service_bulletin', 'error_codes', 'parts_list'] as const;
export type DocKind = (typeof DOC_KINDS)[number];
/** `library`: added by the network; `web_search`: found by Grounding with Google Search, outside the library. */
export const DOC_SOURCES = ['library', 'web_search'] as const;
export type DocSource = (typeof DOC_SOURCES)[number];
export const DOC_STATUSES = ['proposed', 'verified', 'retired'] as const;

export const ROLE_IDS = [
  'tech_owner', 'technician',
  'net_admin', 'net_coordinator', 'net_support', 'net_warranty', 'net_warehouse', 'net_knowledge',
] as const;
export type RoleId = (typeof ROLE_IDS)[number];

export const PERMISSIONS = [
  'case.capture', 'case.read_own', 'case.read_network', 'message.send',
  'claim.submit', 'claim.decide', 'claim.request_info',
  'workorder.create', 'workorder.assign', 'visit.plan',
  'parts.read', 'parts.manage', 'shipment.create',
  'library.read', 'library.propose', 'library.verify',
  'fieldaction.draft', 'fieldaction.approve',
  'partner.manage', 'membership.manage', 'audit.read', 'metrics.read',
  'company.manage', 'customer.local',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const AUDIT_ACTIONS = [
  'payload.approved', 'decision.made', 'claim.submitted', 'claim.info_requested', 'claim.decided',
  'doc.proposed', 'doc.verified', 'doc.retired', 'fieldaction.approved', 'fieldaction.withdrawn',
  'membership.granted', 'membership.revoked', 'shipment.created', 'workorder.assigned',
  'device.read', 'device.write',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];
export const AUDIT_TARGETS = ['case', 'claim', 'doc', 'device', 'fieldAction', 'membership', 'shipment', 'workOrder'] as const;

export const METRIC_KINDS = [
  'first_time_fix_rate', 'claims_complete_first_time', 'claim_decision_hours',
  'unjustified_claims_caught_on_site', 'bytes_kept_on_device', 'bytes_sent',
] as const;
export const METRIC_UNITS = ['ratio', 'hours', 'bytes', 'count'] as const;
