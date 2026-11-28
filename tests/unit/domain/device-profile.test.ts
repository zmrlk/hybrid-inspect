import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DeviceExportError, checkWrite, matchesProfile, parseDeviceProfile, readExport, readings,
} from '../../../src/domain/device-profile';
import type { DevicePack } from '../../../src/domain';

const DIR = 'public/demo/devices';
const before = readExport(readFileSync(`${DIR}/rb-hp-1-before.txt`, 'utf8'));
const after = readExport(readFileSync(`${DIR}/rb-hp-1-after.txt`, 'utf8'));
const profileJson = JSON.parse(readFileSync(`${DIR}/rb-hp-1.profile.json`, 'utf8'));
const profile = parseDeviceProfile(profileJson);
const pack = (JSON.parse(readFileSync('contracts/examples/case-1-heat-pump-fix-on-site.json', 'utf8')).DevicePack as DevicePack[])[0];

describe('RB-HP-1 exports', () => {
  it('both files identify the same controller, and it matches the profile and its pack', () => {
    expect(after.identify).toEqual(before.identify);
    expect(matchesProfile(profile, before)).toBe(true);
    expect(profile.packId).toBe(pack.id);
    expect(pack.models).toContain(before.identify.model);
    expect(before.identify.serial).toMatch(new RegExp(pack.serialPattern!));
  });

  it('the fault code changes after repair', () => {
    expect(readings(before)['fault.active']).toBe('E-HP');
    expect(readings(after)['fault.active']).toBe('none');
  });

  it('both files carry the site data a sanitizer must remove', () => {
    for (const x of [before, after]) {
      const keys = x.entries.map((e) => `${e.section}.${e.key}`);
      expect(keys).toEqual(expect.arrayContaining(['config.wifi.ssid', 'config.wifi.password', 'config.site.gps', 'note.installer']));
    }
  });

  it('every reading in the files is described in the profile', () => {
    const described = profile.readings.map((r) => r.key);
    for (const x of [before, after]) expect(Object.keys(readings(x)).sort()).toEqual([...described].sort());
  });

  it('keeps the source line of each entry', () => {
    const e = before.entries.find((x) => x.key === 'fault.active')!;
    expect(readFileSync(`${DIR}/rb-hp-1-before.txt`, 'utf8').split('\n')[e.line - 1]).toBe('read.fault.active=E-HP');
  });

  it.each([
    ['', 1],
    ['RB-HP-1 EXPORT 2', 1],
    ['RB-HP-1 EXPORT 1\nidentify.manufacturer=Tavmelby', 1],
    ['RB-HP-1 EXPORT 1\nbogus line', 2],
    ['RB-HP-1 EXPORT 1\nserial.x=1', 2],
    ['RB-HP-1 EXPORT 1\nread.a=1\nread.a=2', 3],
  ])('rejects %j at line %i', (text, line) => {
    expect(() => readExport(text)).toThrow(DeviceExportError);
    try { readExport(text); } catch (e) { expect((e as DeviceExportError).line).toBe(line); }
  });
});

describe('RB-HP-1 profile', () => {
  const now = readings(before);

  it('rejects a setting without a limit or condition', () => {
    const bad = { ...profileJson, settings: [{ ...profileJson.settings[2], range: null }] };
    expect(() => parseDeviceProfile(bad)).toThrow(/no range/);
  });

  it('enforces ranges and steps', () => {
    expect(checkWrite(profile, now, 'setting.flow_setpoint_c', '40.5')).toEqual({ ok: true });
    expect(checkWrite(profile, now, 'setting.flow_setpoint_c', '60').ok).toBe(false);
    expect(checkWrite(profile, now, 'setting.flow_setpoint_c', '40.2').ok).toBe(false);
    expect(checkWrite(profile, now, 'setting.pump_speed_pct', '').ok).toBe(false);
  });

  it('enforces conditions on current readings', () => {
    expect(checkWrite(profile, now, 'fault.reset', '1')).toEqual({ ok: true });
    expect(checkWrite(profile, { ...now, 'state.compressor': 'on' }, 'fault.reset', '1')).toEqual({
      ok: false, reason: 'Reset a fault only with the compressor stopped.',
    });
    expect(checkWrite(profile, { ...now, 'sensor.hp_bar': '29' }, 'fault.reset', '1').ok).toBe(false);
    expect(checkWrite(profile, now, 'state.mode', 'heating').ok).toBe(false);
    expect(checkWrite(profile, readings(after), 'state.mode', 'heating')).toEqual({ ok: true });
  });

  it('refuses forbidden, unknown and unapproved writes', () => {
    expect(checkWrite(profile, now, 'counter.compressor_hours', '0').ok).toBe(false);
    expect(checkWrite(profile, now, 'config.wifi.password', 'x').ok).toBe(false);
    expect(checkWrite(profile, now, 'sensor.hp_bar', '10').ok).toBe(false);
    expect(checkWrite({ ...profile, status: 'ai_draft', approvedBy: null }, now, 'setting.pump_speed_pct', '50')).toEqual({
      ok: false, reason: 'profile is not approved',
    });
  });
});
