import { uniqueIdentifier } from './text';
import type { Authorization, Certification, FieldAction, Membership, Role, Technician } from './records';
import type { AuthorizationLevel, Permission, RoleId } from './vocab';

const TECHNICIAN: Permission[] = [
  'case.capture', 'case.read_own', 'message.send', 'claim.submit', 'parts.read',
  'library.read', 'library.propose', 'customer.local',
];

/** Default permission matrix seeded into every demo sandbox (`demos/{id}/roles`); editable as data. */
export const DEFAULT_ROLES: readonly Role[] = [
  { id: 'tech_owner', side: 'technician', label: 'Owner technician', permissions: [...TECHNICIAN, 'company.manage'] },
  { id: 'technician', side: 'technician', label: 'Technician', permissions: TECHNICIAN },
  {
    id: 'net_admin', side: 'network', label: 'Administrator',
    permissions: [
      'case.read_network', 'message.send', 'claim.decide', 'claim.request_info', 'workorder.create', 'workorder.assign',
      'visit.plan', 'parts.read', 'parts.manage', 'shipment.create', 'library.read', 'library.propose', 'library.verify',
      'fieldaction.draft', 'fieldaction.approve', 'partner.manage', 'membership.manage', 'audit.read', 'metrics.read',
    ],
  },
  {
    id: 'net_coordinator', side: 'network', label: 'Coordinator',
    permissions: ['case.read_network', 'workorder.create', 'workorder.assign', 'visit.plan', 'message.send', 'metrics.read'],
  },
  { id: 'net_support', side: 'network', label: 'Technical support', permissions: ['case.read_network', 'message.send', 'library.read', 'library.propose'] },
  {
    id: 'net_warranty', side: 'network', label: 'Warranty officer',
    permissions: ['case.read_network', 'claim.decide', 'claim.request_info', 'message.send', 'library.read'],
  },
  { id: 'net_warehouse', side: 'network', label: 'Warehouse', permissions: ['parts.read', 'parts.manage', 'shipment.create', 'case.read_network'] },
  {
    id: 'net_knowledge', side: 'network', label: 'Knowledge engineer',
    permissions: ['library.read', 'library.propose', 'library.verify', 'fieldaction.draft', 'fieldaction.approve'],
  },
];

/** Union of the permissions of `roleIds`; unknown role ids grant nothing. */
export function permissionsFor(roleIds: readonly RoleId[], roles: readonly Role[] = DEFAULT_ROLES): Permission[] {
  const granted = new Set<Permission>();
  for (const role of roles) if (roleIds.includes(role.id)) role.permissions.forEach((p) => granted.add(p));
  return [...granted];
}

/** The one permission check the UI uses; Firestore rules check the same expanded list. */
export function can(membership: Pick<Membership, 'permissions'> | null | undefined, permission: Permission): boolean {
  return !!membership && membership.permissions.includes(permission);
}

// What each authorization level lets a partner do; an action needs every capability of its minimum level.
const CAPABILITIES: Record<AuthorizationLevel, readonly string[]> = {
  installer: ['install'],
  installer_commissioning: ['install', 'commission'],
  installer_service: ['install', 'service'],
  service: ['service'],
};

function authorizationCovers(have: AuthorizationLevel, need: AuthorizationLevel): boolean {
  return CAPABILITIES[need].every((c) => CAPABILITIES[have].includes(c));
}

const validOn = (validUntil: string | null, day: string) => validUntil === null || validUntil >= day;

export function matchingAuthorizations(auths: readonly Authorization[], manufacturer: string, family: string): Authorization[] {
  const brand = uniqueIdentifier(manufacturer, auths.map(auth => auth.manufacturer));
  const branded = auths.filter(auth => auth.manufacturer === brand);
  const name = uniqueIdentifier(family, branded.map(auth => auth.family));
  return branded.filter(auth => auth.family === name);
}

/** Why a technician may not perform an action; empty when allowed. */
export function eligibilityGaps(
  technician: Pick<Technician, 'authorizations' | 'certifications'>,
  action: Pick<FieldAction, 'requiredQualifications' | 'minAuthorization' | 'filterBy' | 'status'>,
  day: string,
): string[] {
  const gaps: string[] = [];
  if (action.status !== 'approved') gaps.push('action not approved');
  const auth = matchingAuthorizations(technician.authorizations, action.filterBy.manufacturer, action.filterBy.family).some(
    (a: Authorization) => validOn(a.validUntil, day)
      && authorizationCovers(a.level, action.minAuthorization),
  );
  if (!auth) gaps.push(`authorization ${action.minAuthorization}`);
  for (const q of action.requiredQualifications) {
    const valid = technician.certifications.filter((c: Certification) => c.kind === q && validOn(c.validUntil, day));
    // Only a certification the network has verified counts; the technician cannot self-declare one.
    if (valid.length === 0) gaps.push(`qualification ${q}`);
    else if (!valid.some((c) => Boolean(c.verifiedBy))) gaps.push(`qualification ${q} unverified`);
  }
  return gaps;
}

/** Field actions this technician may be offered on `day` (ISO date). */
export function actionsFor<A extends Pick<FieldAction, 'requiredQualifications' | 'minAuthorization' | 'filterBy' | 'status'>>(
  technician: Pick<Technician, 'authorizations' | 'certifications'>,
  actions: readonly A[],
  day: string,
): A[] {
  return actions.filter((a) => eligibilityGaps(technician, a, day).length === 0);
}
