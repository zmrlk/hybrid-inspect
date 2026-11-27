import { DEFAULT_ROLES } from '../permissions';
import type { Role } from '../records';
import { expandAccess, isPermission } from './roles';

/** Who is asking: a stored membership (expanded permissions) or a set of role ids to expand. */
export type Subject = { permissions: readonly unknown[] } | { roleIds: readonly unknown[] } | null | undefined;

/**
 * The single permission check for both sides of the UI. Fails closed: an unknown action,
 * an unknown role, a missing subject or a malformed membership all deny.
 */
export function can(subject: Subject, action: unknown, roles: readonly Role[] = DEFAULT_ROLES): boolean {
  if (!subject || !isPermission(action)) return false;
  if ('permissions' in subject) return Array.isArray(subject.permissions) && subject.permissions.includes(action);
  if (!Array.isArray(subject.roleIds)) return false;
  return expandAccess(subject.roleIds, roles).permissions.includes(action);
}
