import { DEFAULT_ROLES } from '../permissions';
import type { Membership, Role } from '../records';
import { PERMISSIONS, ROLE_IDS, type Permission, type RoleId, type Side } from '../vocab';

/**
 * Permissions only the network side may hold, whatever the editable role data says.
 * A technician-side role carrying one of these is a data error and the permission is dropped.
 */
export const NETWORK_ONLY: ReadonlySet<Permission> = new Set<Permission>([
  'case.read_network', 'claim.decide', 'claim.request_info', 'workorder.create', 'workorder.assign', 'visit.plan',
  'parts.manage', 'shipment.create', 'library.verify', 'fieldaction.draft', 'fieldaction.approve',
  'partner.manage', 'membership.manage', 'audit.read', 'metrics.read',
]);

export const isRoleId = (value: unknown): value is RoleId => (ROLE_IDS as readonly unknown[]).includes(value);
export const isPermission = (value: unknown): value is Permission => (PERMISSIONS as readonly unknown[]).includes(value);

const allowedFor = (role: Role): Permission[] =>
  role.side === 'network' ? [...role.permissions] : role.permissions.filter((p) => !NETWORK_ONLY.has(p));

/** Action × role matrix: for every action, the roles that may perform it. Derived from the role data. */
export function accessMatrix(roles: readonly Role[] = DEFAULT_ROLES): Record<Permission, RoleId[]> {
  const matrix = Object.fromEntries(PERMISSIONS.map((p) => [p, [] as RoleId[]])) as Record<Permission, RoleId[]>;
  for (const role of roles) for (const p of allowedFor(role)) if (!matrix[p].includes(role.id)) matrix[p].push(role.id);
  return matrix;
}

/** The expanded part of a membership document that Firestore rules read: no role lookup at rule time. */
export type ExpandedAccess = Pick<Membership, 'sides' | 'roleIds' | 'permissions'>;

/**
 * Expands role ids into the fields stored on `memberships/{uid}`.
 * Unknown role ids are ignored; with no known role the result grants nothing and `roleIds` is empty,
 * which the Membership schema rejects, so such a membership cannot be written.
 */
export function expandAccess(roleIds: readonly unknown[], roles: readonly Role[] = DEFAULT_ROLES): ExpandedAccess {
  const held = roles.filter((r) => roleIds.includes(r.id));
  const sides = [...new Set<Side>(held.map((r) => r.side))];
  const permissions = [...new Set(held.flatMap(allowedFor))].sort();
  return { sides, roleIds: held.map((r) => r.id), permissions };
}
