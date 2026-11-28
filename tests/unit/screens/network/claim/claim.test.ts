import { describe, expect, it } from 'vitest';
import { createMemoryRepository } from '../../../../../src/data/memory/memoryRepository';
import { DEMO_SEED } from '../../../../../src/data/memory/seed';
import { InvalidTransitionError, permissionsFor, type WarrantyClaim } from '../../../../../src/domain';
import { applyAction, evidenceRows, verdict, type Officer } from '../../../../../src/screens/network/claim/claim';

const officer: Officer = {
  uid: 'uid_officer', role: 'net_warranty', roleIds: ['net_warranty'], networkId: 'net_tavmelby', permissions: permissionsFor(['net_warranty']), technicianId: null,
};

function load(caseId: string) {
  const seed = structuredClone(DEMO_SEED);
  const shared = seed.cases!.find(c => c.id === caseId)!;
  const claim = seed.claims!.find(c => c.id === shared.claimId)!;
  claim.status = 'submitted';
  const device = seed.devices!.find(d => d.id === shared.deviceId)!;
  const pack = seed.devicePacks!.find(p => p.id === device.packId)!;
  return { repo: createMemoryRepository('test', seed), shared, claim, device, pack };
}

describe('claim view', () => {
  it('shows the complete STOP claim as an excluded clause from the source', () => {
    const { shared, claim, device, pack } = load('C-2291');
    const rows = evidenceRows(claim, device, pack, 'Impeller HX-850');
    expect(rows.map(r => [r.label, r.tag])).toEqual([
      ['Reported within 48 h', '8 h 20 m'], ['Annual service in time', 'OK'], ['Serial HX850-26-0186', 'Match'],
      ['Commissioned 02 Feb 2026', 'OK'], ['Impeller kept on site', 'Kept'],
    ]);
    const v = verdict(claim, shared, rows);
    expect(v).toMatchObject({ tone: 'stop', label: 'Excluded · p. 3', suggested: 'unjustified', pdfPage: 3 });
    expect(v.quote).toBe(shared.decision!.warranty.quote);
  });

  it('turns missing evidence into a request, whatever the technician flagged', () => {
    const { shared, claim, device, pack } = load('C-2290');
    claim.evidence.commissioning_record.present = true;
    const rows = evidenceRows(claim, device, pack);
    const missing = rows.filter(r => !r.ok);
    expect(missing.map(r => r.label)).toContain('Nameplate serial photo');
    expect(missing.map(r => r.label)).toContain('Commissioning protocol');
    expect(verdict(claim, shared, rows)).toMatchObject({ suggested: 'needs_info', title: 'Request readable nameplate' });
  });
});

describe('officer actions', () => {
  it('records an exclusion with reason and quote, and the status returns to the technician', async () => {
    const { repo, claim } = load('C-2291');
    await repo.put('claims', claim);
    const event = await applyAction(repo, claim.id, officer,
      { kind: 'decide', status: 'unjustified', reason: 'Dry running exclusion (p. 3).', pdfPage: 3, quote: 'Scorch marks.' }, '2026-11-28T12:00:00.000Z');
    const stored = (await repo.list('claims', { technicianId: claim.technicianId })).find(c => c.id === claim.id)!;
    expect(stored.status).toBe('unjustified');
    expect(stored.decision).toMatchObject({ status: 'unjustified', pdfPage: 3, quote: 'Scorch marks.', decidedBy: 'uid_officer' });
    expect(stored.history.at(-1)).toEqual({ status: 'unjustified', at: '2026-11-28T12:00:00.000Z', by: { role: 'net_warranty', id: 'uid_officer' } });
    expect(event).toMatchObject({ action: 'claim.decided', before: 'submitted', after: 'unjustified' });
  });

  it('refuses a second decision and a technician', async () => {
    const { repo, claim } = load('C-2291');
    await repo.put('claims', claim);
    const accept = { kind: 'decide', status: 'accepted', reason: 'Goodwill.', pdfPage: null, quote: null } as const;
    const technician: Officer = { ...officer, role: 'technician', roleIds: ['technician'], permissions: permissionsFor(['technician']) };
    await expect(applyAction(repo, claim.id, technician, accept)).rejects.toBeInstanceOf(InvalidTransitionError);
    await applyAction(repo, claim.id, officer, accept);
    await expect(applyAction(repo, claim.id, officer, { ...accept, status: 'rejected' })).rejects.toBeInstanceOf(InvalidTransitionError);
    expect((await repo.get('claims', claim.id))!.status).toBe('accepted');
  });

  it('asks for evidence and keeps the request on the claim', async () => {
    const { repo, claim } = load('C-2290');
    await repo.put('claims', claim);
    await applyAction(repo, claim.id, officer, { kind: 'request', missing: ['nameplate_photo'], message: 'Please send: nameplate photo.' });
    const stored = await repo.get('claims', claim.id) as WarrantyClaim;
    expect(stored.status).toBe('needs_info');
    expect(stored.infoRequests.at(-1)).toMatchObject({ missing: ['nameplate_photo'], by: 'uid_officer' });
    expect((await repo.list('auditEvents')).some(e => e.action === 'claim.info_requested' && e.target.id === claim.id)).toBe(true);
  });

  it('never changes the status just by computing the suggestion', async () => {
    const { repo, shared, claim, device, pack } = load('C-2291');
    await repo.put('claims', claim);
    verdict(claim, shared, evidenceRows(claim, device, pack));
    expect((await repo.get('claims', claim.id))!.status).toBe('submitted');
  });
});
