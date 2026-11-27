import { DEFAULT_ROLES, can as membershipCan, permissionsFor, type Permission, type Role } from '../domain';

export type { Permission };

/** Demo sandbox only: the active role lives in memory and resets on reload. */
export const session = $state({ roleId: DEFAULT_ROLES[0].id });

export function activeRole(): Role {
  return DEFAULT_ROLES.find((r) => r.id === session.roleId) ?? DEFAULT_ROLES[0];
}

/** A screen or menu item without a permission is open to every role. */
export function can(permission: Permission | undefined): boolean {
  return !permission || membershipCan({ permissions: permissionsFor([activeRole().id]) }, permission);
}
