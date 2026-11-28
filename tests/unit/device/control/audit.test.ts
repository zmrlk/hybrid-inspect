import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { AuditEventSpec, parse, type FieldAction } from '../../../../src/domain';
import { parseDeviceProfile } from '../../../../src/domain/device-profile';
import { createMemoryRepository, type MemoryRepository } from '../../../../src/data/memory/memoryRepository';
import { AuditContentError, type AuditContext } from '../../../../src/data/audit/events';
import { proposeCommands } from '../../../../src/device/control';
import { executeAudited } from '../../../../src/device/control/audit';
import { createSimulator } from '../../../../src/device/simulator';

const DIR = 'public/demo/devices';
const profile = parseDeviceProfile(JSON.parse(readFileSync(`${DIR}/rb-hp-1.profile.json`, 'utf8')));
const beforeText = readFileSync(`${DIR}/rb-hp-1-before.txt`, 'utf8');
const actions: FieldAction[] = JSON.parse(readFileSync('public/demo/heat-pump/pack.json', 'utf8')).FieldAction;
const cleanHx = actions.find((a) => a.id === 'fa_aw9_clean_hx')!;
const ok = { confirmed: true, by: 'tech_01' } as const;
const ctx: AuditContext = {
  networkId: 'net_tavmelby', at: '2026-11-28T08:00:00Z',
  actor: { uid: 'uid_tech_01', roleIds: ['technician'], technicianId: 'tech_01' },
};

const open: MemoryRepository[] = [];
const repoFor = (id: string) => {
  const repo = createMemoryRepository(id);
  open.push(repo);
  return repo;
};
afterEach(() => open.splice(0).forEach((r) => r.close()));

const fresh = () => createSimulator(profile, beforeText, () => '2026-11-28T08:00:00Z');
const stored = (repo: MemoryRepository) => repo.list('auditEvents');

describe('device control audit trail', () => {
  it('a confirmed write leaves device.read, device.write and the re-read in the shared log', async () => {
    const repo = repoFor('device-audit-write');
    const sim = fresh();
    const [reset] = proposeCommands(cleanHx, profile, sim.read());
    const { result, audit } = await executeAudited(repo, ctx, 'dev_rb_hp_1', sim, reset, ok);
    expect(result.status).toBe('written');
    expect(audit.map((e) => [e.action, e.after])).toEqual([
      ['device.read', 'read'], ['device.write', 'fault.reset:1'], ['device.read', 'read'],
    ]);
    expect(await stored(repo)).toHaveLength(3);
    for (const e of audit) {
      expect(parse(AuditEventSpec, e)).toEqual(e);
      expect(e.target).toEqual({ kind: 'device', id: 'dev_rb_hp_1' });
    }
  });

  it('a write refused at write time still leaves a device.write event marked rejected', async () => {
    const repo = repoFor('device-audit-rejected');
    const sim = fresh();
    const [, heat] = proposeCommands(cleanHx, profile, sim.read());
    const { result, audit } = await executeAudited(repo, ctx, 'dev_rb_hp_1', sim, heat, ok);
    expect(result.status).toBe('rejected');
    expect(audit.map((e) => [e.action, e.after])).toEqual([
      ['device.read', 'read'], ['device.write', 'state.mode:heating:rejected'],
    ]);
  });

  it('keeps readings and refusal texts out of the events', async () => {
    const repo = repoFor('device-audit-content');
    const sim = fresh();
    const [reset, heat] = proposeCommands(cleanHx, profile, sim.read());
    const readings = Object.values(sim.read()).filter((v) => v.length > 3);
    await executeAudited(repo, ctx, 'dev_rb_hp_1', sim, heat, ok);
    await executeAudited(repo, ctx, 'dev_rb_hp_1', sim, reset, ok);
    const text = JSON.stringify(await repo.list('auditEvents'));
    for (const v of [...readings, 'Do not restart heating']) expect(text).not.toContain(v);
  });

  it('a cancelled step writes nothing to the device or the log', async () => {
    const repo = repoFor('device-audit-cancel');
    const sim = fresh();
    const [reset] = proposeCommands(cleanHx, profile, sim.read());
    const { result, audit } = await executeAudited(repo, ctx, 'dev_rb_hp_1', sim, reset, { confirmed: false });
    expect(result.status).toBe('cancelled');
    expect(audit).toEqual([]);
    expect(await repo.list('auditEvents')).toEqual([]);
  });

  it('a value that cannot be logged stops the write before the device is touched', async () => {
    const repo = repoFor('device-audit-token');
    const sim = fresh();
    const [reset] = proposeCommands(cleanHx, profile, sim.read());
    const journalBefore = sim.journal.length;
    await expect(executeAudited(repo, ctx, 'dev_rb_hp_1', sim, { ...reset, value: 'call 555 0100' }, ok))
      .rejects.toThrow(AuditContentError);
    expect(sim.journal.length).toBe(journalBefore);
  });
});
