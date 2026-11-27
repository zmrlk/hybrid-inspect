/**
 * Which approved field actions a technician may be offered, and why the others are refused.
 * The decision engine passes only `eligibleIds` to the model; the refusal reasons go to the
 * technician and to the network partner check. Dates are ISO days, `validUntil` is inclusive.
 */
import {
  eligibilityGaps,
  type Authorization, type AuthorizationLevel, type Certification, type DeviceFamily,
  type FieldAction, type QualificationKind, type Technician,
} from '../../domain';

export type EligibilityAction = Pick<FieldAction, 'id' | 'requiredQualifications' | 'minAuthorization' | 'filterBy' | 'status'>;
export type EligibilityTechnician = Pick<Technician, 'authorizations' | 'certifications'>;

export type Refusal =
  | { code: 'action_not_approved'; status: FieldAction['status'] }
  | { code: 'authorization_missing'; manufacturer: string; family: DeviceFamily }
  | { code: 'authorization_expired'; manufacturer: string; family: DeviceFamily; validUntil: string }
  | { code: 'authorization_level'; have: AuthorizationLevel[]; need: AuthorizationLevel }
  | { code: 'qualification_missing'; kind: QualificationKind }
  | { code: 'qualification_expired'; kind: QualificationKind; validUntil: string }
  | { code: 'qualification_unverified'; kind: QualificationKind }
  | { code: 'contract_gap'; gap: string };

export interface Refused {
  actionId: string;
  reasons: Refusal[];
}

export interface Eligibility {
  eligibleIds: string[];
  refused: Refused[];
}

const validOn = (validUntil: string | null, day: string) => validUntil === null || validUntil >= day;
const latest = (dates: (string | null)[]) => dates.filter((d): d is string => d !== null).sort().at(-1) ?? '';

// Level semantics live in the domain contract; asking it with a single valid authorization keeps one source of truth.
function covers(auth: Authorization, need: AuthorizationLevel): boolean {
  return eligibilityGaps(
    { authorizations: [{ ...auth, validUntil: null }], certifications: [] },
    { requiredQualifications: [], minAuthorization: need, filterBy: { manufacturer: auth.manufacturer, family: auth.family }, status: 'approved' },
    '0000-01-01',
  ).length === 0;
}

function authorizationRefusal(auths: readonly Authorization[], action: EligibilityAction, day: string): Refusal | null {
  const { manufacturer, family } = action.filterBy;
  const matching = auths.filter((a) => a.manufacturer === manufacturer && a.family === family);
  if (matching.length === 0) return { code: 'authorization_missing', manufacturer, family };
  const valid = matching.filter((a) => validOn(a.validUntil, day));
  if (valid.length === 0) return { code: 'authorization_expired', manufacturer, family, validUntil: latest(matching.map((a) => a.validUntil)) };
  if (valid.some((a) => covers(a, action.minAuthorization))) return null;
  return { code: 'authorization_level', have: valid.map((a) => a.level), need: action.minAuthorization };
}

function qualificationRefusal(certs: readonly Certification[], kind: QualificationKind, day: string): Refusal | null {
  const ofKind = certs.filter((c) => c.kind === kind);
  if (ofKind.length === 0) return { code: 'qualification_missing', kind };
  const valid = ofKind.filter((c) => validOn(c.validUntil, day));
  if (valid.length === 0) return { code: 'qualification_expired', kind, validUntil: latest(ofKind.map((c) => c.validUntil)) };
  // A self-declared permit does not count until the network has verified it.
  if (!valid.some((c) => c.verifiedBy !== null)) return { code: 'qualification_unverified', kind };
  return null;
}

/** Every reason this technician may not perform `action` on `day`; empty when allowed. */
export function refusalReasons(technician: EligibilityTechnician, action: EligibilityAction, day: string): Refusal[] {
  const reasons: Refusal[] = [];
  if (action.status !== 'approved') reasons.push({ code: 'action_not_approved', status: action.status });
  const auth = authorizationRefusal(technician.authorizations, action, day);
  if (auth) reasons.push(auth);
  for (const kind of action.requiredQualifications) {
    const q = qualificationRefusal(technician.certifications, kind, day);
    if (q) reasons.push(q);
  }
  // Fails closed if the domain contract ever refuses something this module does not explain.
  if (reasons.length === 0) for (const gap of eligibilityGaps(technician, action, day)) reasons.push({ code: 'contract_gap', gap });
  return reasons;
}

/** Splits the catalog into actions the technician may be offered and refused ones with reasons. */
export function eligibleActions(technician: EligibilityTechnician, actions: readonly EligibilityAction[], day: string): Eligibility {
  const result: Eligibility = { eligibleIds: [], refused: [] };
  for (const action of actions) {
    const reasons = refusalReasons(technician, action, day);
    if (reasons.length === 0) result.eligibleIds.push(action.id);
    else result.refused.push({ actionId: action.id, reasons });
  }
  return result;
}

const PERMIT: Record<QualificationKind, string> = {
  gas: 'gas permit', f_gas: 'F-gas certificate', electrical: 'electrical permit (SEP)', energy: 'energy permit',
};

/** One English sentence for the technician screen and the decision summary. */
export function describeRefusal(r: Refusal): string {
  switch (r.code) {
    case 'action_not_approved': return `The action is ${r.status.replace(/_/g, ' ')}, not approved by the network.`;
    case 'authorization_missing': return `No ${r.manufacturer} authorization for ${r.family.replace(/_/g, ' ')}.`;
    case 'authorization_expired': return `${r.manufacturer} authorization for ${r.family.replace(/_/g, ' ')} expired on ${r.validUntil}.`;
    case 'authorization_level': return `Needs ${r.need.replace(/_/g, ' ')} authorization; you hold ${r.have.join(', ').replace(/_/g, ' ')}.`;
    case 'qualification_missing': return `Needs a ${PERMIT[r.kind]}.`;
    case 'qualification_expired': return `${PERMIT[r.kind][0].toUpperCase()}${PERMIT[r.kind].slice(1)} expired on ${r.validUntil}.`;
    case 'qualification_unverified': return `${PERMIT[r.kind][0].toUpperCase()}${PERMIT[r.kind].slice(1)} is not yet verified by the network.`;
    case 'contract_gap': return `Not allowed: ${r.gap}.`;
  }
}
