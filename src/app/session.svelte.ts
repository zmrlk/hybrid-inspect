// TODO(MOJE-222): replace these types and DEMO_ROLES with `src/domain` (Permission, Role, DEFAULT_ROLES, can)
// once the domain contract is merged; ids and permission names already match it.
export type Permission =
  | 'case.capture' | 'case.read_own' | 'case.read_network' | 'message.send' | 'claim.submit' | 'claim.decide'
  | 'workorder.assign' | 'parts.read' | 'library.read' | 'customer.local' | 'partner.manage'
  | 'membership.manage' | 'metrics.read';

export interface DemoRole {
  id: string;
  side: 'technician' | 'network';
  label: string;
  permissions: readonly Permission[];
}

const TECHNICIAN: Permission[] = ['case.capture', 'case.read_own', 'message.send', 'claim.submit', 'parts.read', 'library.read', 'customer.local'];

export const DEMO_ROLES: readonly DemoRole[] = [
  { id: 'tech_owner', side: 'technician', label: 'Owner technician', permissions: TECHNICIAN },
  { id: 'technician', side: 'technician', label: 'Technician', permissions: TECHNICIAN },
  {
    id: 'net_admin', side: 'network', label: 'Administrator',
    permissions: ['case.read_network', 'message.send', 'claim.decide', 'workorder.assign', 'parts.read', 'library.read', 'partner.manage', 'membership.manage', 'metrics.read'],
  },
  { id: 'net_coordinator', side: 'network', label: 'Coordinator', permissions: ['case.read_network', 'workorder.assign', 'message.send', 'metrics.read'] },
  { id: 'net_support', side: 'network', label: 'Technical support', permissions: ['case.read_network', 'message.send', 'library.read'] },
  { id: 'net_warranty', side: 'network', label: 'Warranty officer', permissions: ['case.read_network', 'claim.decide', 'message.send', 'library.read'] },
  { id: 'net_warehouse', side: 'network', label: 'Warehouse', permissions: ['parts.read', 'case.read_network'] },
  { id: 'net_knowledge', side: 'network', label: 'Knowledge engineer', permissions: ['library.read'] },
];

/** Demo sandbox only: the active role lives in memory and resets on reload. */
export const session = $state({ roleId: DEMO_ROLES[0].id });

export function activeRole(): DemoRole {
  return DEMO_ROLES.find((r) => r.id === session.roleId) ?? DEMO_ROLES[0];
}

export function can(permission: Permission | undefined): boolean {
  return !permission || activeRole().permissions.includes(permission);
}
