import { describe, expect, it } from 'vitest';
import { actionsFor, can, eligibilityGaps, permissionsFor, type FieldAction, type Technician } from '../../../src/domain';

const tech: Pick<Technician, 'authorizations' | 'certifications'> = {
  authorizations: [{ manufacturer: 'Tavmelby', family: 'heat_pump', level: 'installer_service', validUntil: '2027-12-31', grantedBy: 'net_admin_01' }],
  certifications: [
    { kind: 'f_gas', grade: null, scope: null, number: 'FG-1', validUntil: '2026-06-30', verifiedBy: { id: 'net_admin_01', at: '2026-01-10T09:00:00Z' } },
    { kind: 'electrical', grade: 'E', scope: 'G1', number: 'SEP-1', validUntil: null, verifiedBy: { id: 'net_admin_01', at: '2026-01-10T09:00:00Z' } },
    { kind: 'energy', grade: 'E', scope: 'G2', number: 'SEP-2', validUntil: null, verifiedBy: null },
  ],
};
const action = (over: Partial<FieldAction> = {}) => ({
  requiredQualifications: ['electrical'] as FieldAction['requiredQualifications'],
  minAuthorization: 'service' as const, filterBy: { manufacturer: 'Tavmelby', family: 'heat_pump' as const }, status: 'approved' as const, ...over,
});

describe('permissions', () => {
  it('expands roles and checks one permission', () => {
    const permissions = permissionsFor(['net_warranty']);
    expect(can({ permissions }, 'claim.decide')).toBe(true);
    expect(can({ permissions }, 'fieldaction.approve')).toBe(false);
    expect(can(null, 'claim.decide')).toBe(false);
  });

  it('gives the owner of a one-person company everything a technician has plus company management', () => {
    const owner = permissionsFor(['tech_owner']);
    expect(permissionsFor(['technician']).every((p) => owner.includes(p))).toBe(true);
    expect(owner).toContain('company.manage');
  });
});

describe('field action eligibility', () => {
  it('allows an approved action the technician is authorized and qualified for', () => {
    expect(eligibilityGaps(tech, action(), '2026-11-28')).toEqual([]);
  });

  it('blocks a missing or expired qualification', () => {
    expect(eligibilityGaps(tech, action({ requiredQualifications: ['f_gas'] }), '2026-11-28')).toEqual(['qualification f_gas']);
    expect(eligibilityGaps(tech, action({ requiredQualifications: ['gas'] }), '2026-11-28')).toEqual(['qualification gas']);
  });

  it('does not count a certification the network has not verified', () => {
    expect(eligibilityGaps(tech, action({ requiredQualifications: ['energy'] }), '2026-11-28')).toEqual(['qualification energy unverified']);
  });

  it('blocks an authorization level that does not cover the action', () => {
    expect(eligibilityGaps(tech, action({ minAuthorization: 'installer_commissioning' }), '2026-11-28')).toEqual(['authorization installer_commissioning']);
    expect(eligibilityGaps(tech, action({ filterBy: { manufacturer: 'Other', family: 'heat_pump' } }), '2026-11-28')).toEqual(['authorization service']);
  });

  it('never offers an unapproved action', () => {
    expect(actionsFor(tech, [action(), action({ status: 'ai_draft' })], '2026-11-28')).toHaveLength(1);
  });
});
