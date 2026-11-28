import { afterEach, describe, expect, it } from 'vitest';
import { DomainValidationError, parse, AuditEventSpec } from '../../../../src/domain';
import { createMemoryRepository, type MemoryRepository } from '../../../../src/data/memory/memoryRepository';
import { buildExampleSeed } from '../../../../src/data/memory/seed';
import {
  AuditContentError, approveExport, buildAuditEvent, decideClaim, type AuditContext,
} from '../../../../src/data/audit/events';

const open: MemoryRepository[] = [];
const sandbox = (id: string) => {
  const repo = createMemoryRepository(id, buildExampleSeed());
  open.push(repo);
  return repo;
};
afterEach(() => open.splice(0).forEach((r) => r.close()));

const tech: AuditContext = {
  networkId: 'net_aurel', at: '2026-11-28T09:00:00Z',
  actor: { uid: 'uid_tech_01', roleIds: ['technician'], technicianId: 'tech_01' },
};
const officer: AuditContext = {
  networkId: 'net_aurel', at: '2026-11-28T10:30:00Z',
  actor: { uid: 'uid_net_warranty_01', roleIds: ['net_warranty'], technicianId: null },
};
const CONTACT_NOTE = 'Call Alex Doe +1 555 0100, 12 Elm Street';

const firstCase = async (repo: MemoryRepository) => (await repo.list('cases'))[0]!;
const openClaim = async (repo: MemoryRepository) => {
  const claim = (await repo.list('claims')).find((c) => !c.decision)
    ?? { ...(await repo.list('claims'))[0]!, decision: null, status: 'submitted' as const };
  await repo.put('claims', claim);
  return claim;
};
const decided = (claim: Awaited<ReturnType<typeof openClaim>>, reason: string) => ({
  ...claim, status: 'accepted' as const,
  decision: { status: 'accepted' as const, reason, pdfPage: 4, quote: null, decidedBy: 'net_warranty_01', decidedAt: officer.at },
});

describe('audit events', () => {
  it('export approval and warranty decision each leave exactly one matching event', async () => {
    const repo = sandbox('audit-one-each');
    const before = (await repo.list('auditEvents')).length;
    const c = await firstCase(repo);
    const approval = await approveExport(repo, tech, { ...c, payload: { ...c.payload, version: 'r2' } });
    const claim = await openClaim(repo);
    const decision = await decideClaim(repo, officer, decided(claim, 'Covered under clause 4.2.'));

    const events = await repo.list('auditEvents');
    expect(events).toHaveLength(before + 2);
    expect(approval).toMatchObject({ action: 'payload.approved', target: { kind: 'case', id: c.id }, after: 'v:r2' });
    expect(decision).toMatchObject({ action: 'claim.decided', target: { kind: 'claim', id: claim.id }, before: 'submitted', after: 'accepted' });
    for (const e of [approval, decision]) expect(() => parse(AuditEventSpec, e)).not.toThrow();
    expect((await repo.get('claims', claim.id))?.status).toBe('accepted');
  });

  it('a retried action keeps a single event', async () => {
    const repo = sandbox('audit-retry');
    const claim = await openClaim(repo);
    const before = (await repo.list('auditEvents')).length;
    const first = await decideClaim(repo, officer, decided(claim, 'Covered.'));
    const again = await decideClaim(repo, { ...officer, at: '2026-11-28T10:31:00Z' }, decided(claim, 'Covered.'));
    expect(again).toEqual(first);
    expect(await repo.list('auditEvents')).toHaveLength(before + 1);
  });

  it('a claim reopened and accepted again, or decided by another officer, gets its own event', async () => {
    const repo = sandbox('audit-reopen');
    const claim = await openClaim(repo);
    const before = (await repo.list('auditEvents')).length;
    const first = await decideClaim(repo, officer, decided(claim, 'Covered.'));
    await repo.put('claims', { ...claim, status: 'needs_info' });
    const second = await decideClaim(repo, { ...officer, at: '2026-11-29T08:00:00Z' }, decided(claim, 'Covered.'));
    const other = { ...officer, actor: { ...officer.actor, uid: 'uid_net_warranty_02' } };
    const third = await decideClaim(repo, other, decided(claim, 'Covered.'));
    expect(new Set([first.id, second.id, third.id]).size).toBe(3);
    expect(second.before).toBe('needs_info');
    expect(third.actor.uid).toBe('uid_net_warranty_02');
    expect(await repo.list('auditEvents')).toHaveLength(before + 3);
  });

  it('a failed action leaves no event', async () => {
    const repo = sandbox('audit-fail');
    const c = await firstCase(repo);
    const before = (await repo.list('auditEvents')).length;
    const invalid = { ...c, payload: { ...c.payload, version: 'r3', imageSha256: 'short' } };
    await expect(approveExport(repo, tech, invalid)).rejects.toBeInstanceOf(DomainValidationError);
    expect(await repo.list('auditEvents')).toHaveLength(before);
  });

  it('customer contact in a note never reaches the event', async () => {
    const repo = sandbox('audit-privacy');
    const claim = await openClaim(repo);
    const event = await decideClaim(repo, officer, decided(claim, CONTACT_NOTE));
    expect(JSON.stringify(event)).not.toMatch(/Doe|555 0100|Elm Street/);
    await expect(buildAuditEvent(officer, 'claim.decided', { kind: 'claim', id: claim.id }, null, CONTACT_NOTE))
      .rejects.toBeInstanceOf(AuditContentError);
  });
});
