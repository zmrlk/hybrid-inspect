import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createSimulator, startDemoSimulator, SIMULATED_SOURCE } from '../../../src/device/simulator';
import { matchesProfile, parseDeviceProfile, readExport, readings } from '../../../src/domain/device-profile';

const DIR = 'public/demo/devices';
const beforeText = readFileSync(`${DIR}/rb-hp-1-before.txt`, 'utf8');
const profileJson = JSON.parse(readFileSync(`${DIR}/rb-hp-1.profile.json`, 'utf8'));
const profile = parseDeviceProfile(profileJson);
const after = readings(readExport(readFileSync(`${DIR}/rb-hp-1-after.txt`, 'utf8')));

const diskFetch = (async (url: string) => {
  const name = String(url).split('/').pop()!;
  try {
    return new Response(readFileSync(`${DIR}/${name}`, 'utf8'));
  } catch {
    return new Response('', { status: 404 });
  }
}) as typeof fetch;

const fresh = () => createSimulator(profile, beforeText, () => '2026-11-28T08:00:00Z');

describe('RB-HP-1 simulator', () => {
  it('starts in one call from the demo files and labels itself as simulated', async () => {
    const sim = await startDemoSimulator(diskFetch, '/demo/devices/');
    expect(sim.source).toBe(SIMULATED_SOURCE);
    expect(sim.identify()).toEqual(readExport(beforeText).identify);
    expect(sim.read()['fault.active']).toBe('E-HP');
  });

  it('fails when a demo file is missing', async () => {
    const broken = (async () => new Response('', { status: 404 })) as typeof fetch;
    await expect(startDemoSimulator(broken, '/demo/devices/')).rejects.toThrow(/cannot load/);
  });

  it('exports identify and readings in the RB-HP-1 format', () => {
    const x = readExport(fresh().exportText());
    expect(matchesProfile(profile, x)).toBe(true);
    expect(readings(x)).toEqual(readings(readExport(beforeText)));
    expect(x.entries.some((e) => e.section === 'config')).toBe(true);
  });

  it('a re-read shows the effect of allowed writes and ends where the after-repair export is', () => {
    const sim = fresh();
    expect(sim.write('fault.reset', '1')).toEqual({ ok: true });
    expect(sim.write('state.mode', 'heating')).toEqual({ ok: true });
    expect(sim.write('setting.flow_setpoint_c', '40.5')).toEqual({ ok: true });
    const r = readings(readExport(sim.exportText()));
    for (const k of ['fault.active', 'fault.history', 'state.mode', 'state.compressor']) expect(r[k]).toBe(after[k]);
    expect(r['setting.flow_setpoint_c']).toBe('40.5');
  });

  it('a forbidden write, a limit breach and an unmet condition leave the state unchanged', () => {
    const sim = fresh();
    const start = sim.exportText();
    const refused = [
      sim.write('counter.compressor_hours', '0'),
      sim.write('safety.hp_cutout_bar', '40'),
      sim.write('config.wifi.ssid', 'x'),
      sim.write('sensor.hp_bar', '10'),
      sim.write('setting.flow_setpoint_c', '60'),
      sim.write('setting.flow_setpoint_c', '40.3'),
      sim.write('setting.pump_speed_pct', ''),
      sim.write('state.mode', 'off'),
      sim.write('state.mode', 'heating'),
    ];
    expect(refused.every((x) => !x.ok)).toBe(true);
    expect(refused[8]).toEqual({ ok: false, reason: 'Do not restart heating while a fault is active.' });
    expect(sim.exportText()).toBe(start);
  });

  it('refuses a reset while the compressor runs', () => {
    const sim = createSimulator(profile, beforeText.replace('read.state.compressor=off', 'read.state.compressor=on'));
    expect(sim.write('fault.reset', '1')).toEqual({ ok: false, reason: 'Reset a fault only with the compressor stopped.' });
    expect(sim.read()['fault.active']).toBe('E-HP');
  });

  it('refuses every write when the profile is not approved', () => {
    const draft = parseDeviceProfile({ ...profileJson, status: 'ai_draft', approvedBy: null });
    const sim = createSimulator(draft, beforeText);
    expect(sim.write('setting.pump_speed_pct', '50').ok).toBe(false);
    expect(sim.read()['setting.pump_speed_pct']).toBe('70');
  });

  it('refuses a setting the profile allows but the simulator cannot apply', () => {
    const extra = parseDeviceProfile({
      ...profileJson,
      settings: [...profileJson.settings, { key: 'setting.dhw_c', description: 'Hot water.', unit: '°C', range: { min: 40, max: 60, step: 1 }, allowed: null, conditions: [] }],
    });
    expect(createSimulator(extra, beforeText).write('setting.dhw_c', '50')).toEqual({ ok: false, reason: 'the simulator cannot apply setting.dhw_c' });
  });

  it('rejects an export of another device', () => {
    expect(() => createSimulator(profile, beforeText.replace('identify.model=AW-9', 'identify.model=AW-12'))).toThrow(/does not match/);
  });

  it('journals every identify, read and write, refused ones with a reason', () => {
    const sim = fresh();
    sim.identify();
    sim.read();
    sim.write('counter.starts', '0');
    sim.write('fault.reset', '1');
    expect(sim.journal.map((j) => [j.op, j.ok])).toEqual([['identify', true], ['read', true], ['write', false], ['write', true]]);
    expect(sim.journal[2].reason).toBe('Counters are warranty evidence and are never written.');
  });
});
