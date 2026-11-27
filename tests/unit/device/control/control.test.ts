import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ControlError, execute, proposeCommands, type ControlTarget } from '../../../../src/device/control';
import { createSimulator } from '../../../../src/device/simulator';
import { parseDeviceProfile } from '../../../../src/domain/device-profile';
import type { FieldAction } from '../../../../src/domain';

const DIR = 'public/demo/devices';
const profile = parseDeviceProfile(JSON.parse(readFileSync(`${DIR}/rb-hp-1.profile.json`, 'utf8')));
const beforeText = readFileSync(`${DIR}/rb-hp-1-before.txt`, 'utf8');
const actions: FieldAction[] = JSON.parse(readFileSync('public/demo/heat-pump/pack.json', 'utf8')).FieldAction;
const cleanHx = actions.find((a) => a.id === 'fa_aw9_clean_hx')!;
const ok = { confirmed: true, by: 'tech_01' } as const;

const fresh = () => createSimulator(profile, beforeText, () => '2026-11-28T08:00:00Z');

describe('supervised control', () => {
  it('proposes the commands of an approved action step with the profile limits', () => {
    const sim = fresh();
    const [reset, heat] = proposeCommands(cleanHx, profile, sim.read());
    expect(reset).toMatchObject({ key: 'fault.reset', value: '1', stepText: 'Restore power and clear E-HP', check: { ok: true } });
    expect(reset.limits).toEqual(['one of 1', 'Reset a fault only with the compressor stopped.', 'High pressure must fall below 28 bar before a reset.']);
    expect(heat.check).toEqual({ ok: false, reason: 'Do not restart heating while a fault is active.' });
  });

  it('after confirmation writes to the simulator, re-reads and shows the measured change with its events', () => {
    const sim = fresh();
    const [reset, heat] = proposeCommands(cleanHx, profile, sim.read());
    const r1 = execute(sim, reset, ok);
    expect(r1.status).toBe('written');
    if (r1.status !== 'written') return;
    expect(r1.changes).toEqual([
      { key: 'fault.active', before: 'E-HP', after: 'none' },
      { key: 'fault.history', before: 'E-HP@2026-11-28T07:41:00Z;E-HP@2026-11-27T22:15:00Z', after: 'E-HP@2026-11-28T07:41:00Z/cleared;E-HP@2026-11-27T22:15:00Z' },
    ]);
    expect(r1.events.map((e) => [e.op, e.key ?? null, e.ok])).toEqual([['read', null, true], ['write', 'fault.reset', true], ['read', null, true]]);

    // Stale pre-check: heating was refused at proposal time, the write-time check sees the reset.
    const r2 = execute(sim, heat, ok);
    expect(r2.status === 'written' && r2.changes.map((c) => c.key)).toEqual(['state.mode', 'state.compressor']);
  });

  it('a cancel writes and reads nothing', () => {
    const sim = fresh();
    const [reset] = proposeCommands(cleanHx, profile, sim.read());
    const n = sim.journal.length;
    expect(execute(sim, reset, { confirmed: false })).toEqual({ status: 'cancelled', reason: 'cancelled by the technician', events: [] });
    expect(sim.journal.length).toBe(n);
    expect(sim.read()['fault.active']).toBe('E-HP');
  });

  it('re-checks conditions at write time and leaves the state unchanged on a breach', () => {
    const sim = fresh();
    const [reset, heat] = proposeCommands(cleanHx, profile, sim.read());
    execute(sim, reset, ok);
    execute(sim, heat, ok);
    const r = execute(sim, reset, ok);
    expect(r).toMatchObject({ status: 'rejected', reason: 'Reset a fault only with the compressor stopped.' });
    expect(r.events.map((e) => [e.op, e.ok])).toEqual([['read', true], ['write', false]]);
    expect(sim.read()['state.compressor']).toBe('on');
  });

  it('refuses a value outside the limits even when it reaches execute', () => {
    const sim = fresh();
    const [reset] = proposeCommands(cleanHx, profile, sim.read());
    const r = execute(sim, { ...reset, key: 'setting.flow_setpoint_c', value: '70' }, ok);
    expect(r).toMatchObject({ status: 'rejected', reason: 'setting.flow_setpoint_c must be between 25 and 55' });
    expect(sim.read()['setting.flow_setpoint_c']).toBe('35.0');
  });

  it('never writes to a target that is not the simulator', () => {
    const sim = fresh();
    const [reset] = proposeCommands(cleanHx, profile, sim.read());
    const calls: string[] = [];
    const real: ControlTarget = {
      source: 'device',
      journal: [],
      read: () => (calls.push('read'), {}),
      write: () => (calls.push('write'), { ok: true }),
    };
    expect(execute(real, reset, ok)).toMatchObject({ status: 'refused', reason: 'writes go only to the simulator' });
    expect(calls).toEqual([]);
  });

  it('proposes nothing from an unapproved action or another pack', () => {
    const sim = fresh();
    expect(() => proposeCommands({ ...cleanHx, status: 'ai_draft', approvedBy: null }, profile, sim.read())).toThrow(ControlError);
    expect(() => proposeCommands({ ...cleanHx, packId: 'pack_other' }, profile, sim.read())).toThrow(/another device pack/);
    expect(proposeCommands(actions.find((a) => a.id === 'fa_aw9_replace_fan')!, profile, sim.read())).toEqual([]);
  });
});
