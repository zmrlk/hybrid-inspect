import { describe, expect, it } from 'vitest';
import { actionsFor, type Certification } from '../../../../src/domain';
import { EXTRA_TECHNICIANS } from '../../../../src/data/memory/seed/network';
import {
  describeRefusal, eligibleActions, refusalReasons, type EligibilityAction, type EligibilityTechnician,
} from '../../../../src/rules/qualifications/eligible';

const DAY = '2026-11-28';
const verified = { id: 'net_admin_01', at: '2026-01-10T09:00:00Z' };

const fgas = (over: Partial<Certification> = {}): Certification => ({
  kind: 'f_gas', grade: null, scope: null, number: 'FG-DEMO-0001', validUntil: '2029-06-30', verifiedBy: verified, ...over,
});
const sep = (over: Partial<Certification> = {}): Certification => ({
  kind: 'electrical', grade: 'E', scope: 'G1', number: 'SEP-DEMO-0001', validUntil: '2030-02-28', verifiedBy: verified, ...over,
});

const partner: EligibilityTechnician = {
  authorizations: [{ manufacturer: 'Tavmelby', family: 'heat_pump', level: 'installer_service', validUntil: '2027-12-31', grantedBy: 'net_admin_01' }],
  certifications: [fgas(), sep()],
};

const refrigerant: EligibilityAction = {
  id: 'fa_refrigerant_top_up', requiredQualifications: ['f_gas', 'electrical'], minAuthorization: 'service',
  filterBy: { manufacturer: 'Tavmelby', family: 'heat_pump' }, status: 'approved',
};

const codes = (t: EligibilityTechnician, a: EligibilityAction = refrigerant) => refusalReasons(t, a, DAY).map((r) => r.code);

describe('eligibleActions', () => {
  it('a partner with valid permits sees the approved action within the authorization', () => {
    expect(eligibleActions(partner, [refrigerant], DAY)).toEqual({ eligibleIds: ['fa_refrigerant_top_up'], refused: [] });
  });

  it('an expired F-gas certificate blocks the action', () => {
    const t = { ...partner, certifications: [fgas({ validUntil: '2026-11-27' }), sep()] };
    expect(refusalReasons(t, refrigerant, DAY)).toEqual([{ code: 'qualification_expired', kind: 'f_gas', validUntil: '2026-11-27' }]);
  });

  it('a certificate valid until today still counts', () => {
    expect(codes({ ...partner, certifications: [fgas({ validUntil: DAY }), sep()] })).toEqual([]);
  });

  it('a missing SEP permit blocks the action', () => {
    expect(codes({ ...partner, certifications: [fgas()] })).toEqual(['qualification_missing']);
  });

  it('an unverified certificate blocks the action', () => {
    expect(codes({ ...partner, certifications: [fgas({ verifiedBy: null }), sep()] })).toEqual(['qualification_unverified']);
  });

  it('an authorization for another family blocks the action', () => {
    const t = { ...partner, authorizations: [{ ...partner.authorizations[0], family: 'espresso_machine' as const }] };
    expect(refusalReasons(t, refrigerant, DAY)).toEqual([{ code: 'authorization_missing', manufacturer: 'Tavmelby', family: 'heat_pump' }]);
  });

  it('an authorization of another manufacturer blocks the action', () => {
    expect(codes({ ...partner, authorizations: [{ ...partner.authorizations[0], manufacturer: 'Brevaro' }] })).toEqual(['authorization_missing']);
  });

  it('an expired authorization blocks the action', () => {
    expect(codes({ ...partner, authorizations: [{ ...partner.authorizations[0], validUntil: '2026-01-31' }] })).toEqual(['authorization_expired']);
  });

  it('an insufficient authorization level blocks the action', () => {
    const t = { ...partner, authorizations: [{ ...partner.authorizations[0], level: 'installer_commissioning' as const }] };
    expect(refusalReasons(t, refrigerant, DAY)).toEqual([{ code: 'authorization_level', have: ['installer_commissioning'], need: 'service' }]);
  });

  it('a draft or withdrawn action is never offered', () => {
    expect(codes(partner, { ...refrigerant, status: 'ai_draft' })).toEqual(['action_not_approved']);
    expect(codes(partner, { ...refrigerant, status: 'withdrawn' })).toEqual(['action_not_approved']);
  });

  it('lists every reason, not only the first', () => {
    const t: EligibilityTechnician = { authorizations: [], certifications: [fgas({ validUntil: '2025-01-01' })] };
    expect(codes(t)).toEqual(['authorization_missing', 'qualification_expired', 'qualification_missing']);
  });

  it('agrees with the domain contract on every combination it refuses or allows', () => {
    const technicians: EligibilityTechnician[] = [
      partner,
      { ...partner, certifications: [fgas({ verifiedBy: null }), sep({ validUntil: '2020-01-01' })] },
      { ...partner, authorizations: [{ ...partner.authorizations[0], level: 'installer' }] },
      ...EXTRA_TECHNICIANS,
    ];
    const actions: EligibilityAction[] = (['installer', 'installer_commissioning', 'installer_service', 'service'] as const)
      .flatMap((level) => [{ ...refrigerant, id: `${level}_q`, minAuthorization: level }, { ...refrigerant, id: `${level}`, minAuthorization: level, requiredQualifications: [] }]);
    for (const t of technicians) {
      expect(eligibleActions(t, actions, DAY).eligibleIds).toEqual(actionsFor(t, actions, DAY).map((a) => a.id));
    }
  });
});

describe('demo technicians', () => {
  const byId = (id: string) => EXTRA_TECHNICIANS.find((t) => t.id === id)!;

  it('the expired SEP permit of the demo technician blocks an electrical action', () => {
    const reasons = refusalReasons(byId('tech_04'), { ...refrigerant, minAuthorization: 'installer_commissioning' }, DAY);
    expect(reasons).toEqual([{ code: 'qualification_expired', kind: 'electrical', validUntil: '2026-10-31' }]);
    expect(describeRefusal(reasons[0])).toBe('Electrical permit (SEP) expired on 2026-10-31.');
  });

  it('an installer-level partner is refused a service action with a readable reason', () => {
    const pump: EligibilityAction = {
      id: 'fa_hx_replace_impeller', requiredQualifications: [], minAuthorization: 'service',
      filterBy: { manufacturer: 'Halvorn Industrial Pumps', family: 'industrial_pump' }, status: 'approved',
    };
    const [reason] = refusalReasons(byId('tech_05'), pump, DAY);
    expect(describeRefusal(reason)).toBe('Needs service authorization; you hold installer.');
  });
});
