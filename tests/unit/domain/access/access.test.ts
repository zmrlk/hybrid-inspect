import { describe, expect, it } from 'vitest';
import { DEFAULT_ROLES, MembershipSpec, PERMISSIONS, ROLE_IDS, parse, type Permission, type RoleId } from '../../../../src/domain';
import { can } from '../../../../src/domain/access/can';
import { NETWORK_ONLY, accessMatrix, expandAccess } from '../../../../src/domain/access/roles';

// Reviewed expectation, written out independently of the role data so a data edit shows up as a failing row.
const TECH: Permission[] = [
  'case.capture', 'case.read_own', 'claim.submit', 'customer.local', 'library.propose', 'library.read', 'message.send', 'parts.read',
];
const EXPECTED: Record<RoleId, Permission[]> = {
  tech_owner: [...TECH, 'company.manage'],
  technician: TECH,
  net_admin: [
    'audit.read', 'case.read_network', 'claim.decide', 'claim.request_info', 'fieldaction.approve', 'fieldaction.draft',
    'library.propose', 'library.read', 'library.verify', 'membership.manage', 'message.send', 'metrics.read',
    'partner.manage', 'parts.manage', 'parts.read', 'shipment.create', 'visit.plan', 'workorder.assign', 'workorder.create',
  ],
  net_coordinator: ['case.read_network', 'message.send', 'metrics.read', 'visit.plan', 'workorder.assign', 'workorder.create'],
  net_support: ['case.read_network', 'library.propose', 'library.read', 'message.send'],
  net_warranty: ['case.read_network', 'claim.decide', 'claim.request_info', 'library.read', 'message.send'],
  net_warehouse: ['case.read_network', 'parts.manage', 'parts.read', 'shipment.create'],
  net_knowledge: ['fieldaction.approve', 'fieldaction.draft', 'library.propose', 'library.read', 'library.verify'],
};

describe('access matrix', () => {
  it.each(ROLE_IDS)('%s may do exactly its row of the matrix', (role) => {
    const allowed = PERMISSIONS.filter((p) => can({ roleIds: [role] }, p));
    expect([...allowed].sort()).toEqual([...EXPECTED[role]].sort());
    const matrix = accessMatrix();
    for (const p of PERMISSIONS) expect(matrix[p].includes(role)).toBe(EXPECTED[role].includes(p));
  });

  it('gives a stored membership the same answer as its role ids', () => {
    for (const role of ROLE_IDS) {
      const membership = expandAccess([role]);
      for (const p of PERMISSIONS) expect(can(membership, p)).toBe(can({ roleIds: [role] }, p));
    }
  });

  it('denies unknown actions, unknown roles and missing subjects', () => {
    expect(can({ roleIds: ['net_admin'] }, 'claim.delete')).toBe(false);
    expect(can({ roleIds: ['superuser'] }, 'claim.decide')).toBe(false);
    expect(can({ permissions: ['claim.decide'] }, 'claim.approve')).toBe(false);
    expect(can({ roleIds: 'net_admin' as unknown as string[] }, 'claim.decide')).toBe(false);
    expect(can(null, 'case.capture')).toBe(false);
    expect(can(undefined, 'case.capture')).toBe(false);
  });

  it('never lets the technician side decide a warranty claim, even with edited role data', () => {
    const tampered = DEFAULT_ROLES.map((r) => (r.side === 'technician' ? { ...r, permissions: [...r.permissions, 'claim.decide' as const] } : r));
    for (const role of ['tech_owner', 'technician'] as const) {
      expect(can({ roleIds: [role] }, 'claim.decide')).toBe(false);
      expect(can({ roleIds: [role] }, 'claim.decide', tampered)).toBe(false);
      expect(expandAccess([role], tampered).permissions).not.toContain('claim.decide');
    }
    expect(accessMatrix(tampered)['claim.decide']).toEqual(['net_admin', 'net_warranty']);
    expect(NETWORK_ONLY.has('claim.decide')).toBe(true);
  });
});

describe('expanded membership for Firestore', () => {
  it('unions roles and sides and passes the Membership schema', () => {
    const access = expandAccess(['tech_owner', 'net_warranty', 'bogus']);
    expect(access.sides.sort()).toEqual(['network', 'technician']);
    expect(access.roleIds).toEqual(['tech_owner', 'net_warranty']);
    expect(access.permissions).toContain('claim.decide');
    expect(access.permissions).toContain('company.manage');
    const membership = {
      uid: 'anon_uid_1', ...access, technicianId: 'tech_01', companyId: 'co_01', networkId: 'net_01',
      grantedBy: 'net_admin_01', grantedAt: '2026-11-27T18:00:00Z', joinCode: null,
    };
    expect(parse(MembershipSpec, membership)).toEqual(membership);
  });

  it('produces a membership the schema rejects when no role is known', () => {
    const access = expandAccess(['bogus']);
    expect(access).toEqual({ sides: [], roleIds: [], permissions: [] });
    expect(() => parse(MembershipSpec, {
      uid: 'u', ...access, technicianId: null, companyId: null, networkId: 'net_01', grantedBy: null, grantedAt: '2026-11-27T18:00:00Z', joinCode: null,
    })).toThrow();
  });
});
