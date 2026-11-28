import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { FieldAction } from '../../../../../src/domain';
import { parseDeviceProfile } from '../../../../../src/domain/device-profile';
import { proposeCommands } from '../../../../../src/device/control';
import { createSimulator } from '../../../../../src/device/simulator';
import { comparison, interlocks, removalLabel, verdict } from '../../../../../src/screens/tech/device/station';

const profile = parseDeviceProfile(JSON.parse(readFileSync('public/demo/devices/rb-hp-1.profile.json', 'utf8')));
const before = readFileSync('public/demo/devices/rb-hp-1-before.txt', 'utf8');
const action = (JSON.parse(readFileSync('public/demo/heat-pump/pack.json', 'utf8')).FieldAction as FieldAction[])[0];

describe('device station view', () => {
  it('shows each interlock of the reset with the current reading', () => {
    const sim = createSimulator(profile, before);
    const [reset] = proposeCommands(action, profile, sim.read());
    expect(interlocks(reset, profile, sim.read())).toEqual([
      { label: 'compressor == off', status: 'Safe', met: true },
      { label: 'hp_bar < 28 bar', status: '24.0 bar', met: true },
    ]);
    const hot = { ...sim.read(), 'sensor.hp_bar': '29.4', 'state.compressor': 'on' };
    expect(interlocks(reset, profile, hot).map(c => [c.status, c.met])).toEqual([['Blocked', false], ['29.4 bar · Blocked', false]]);
  });

  it('compares the readings before and after a write without cutting numbers', () => {
    const after = createSimulator(profile, readFileSync('public/demo/devices/rb-hp-1-after.txt', 'utf8')).read();
    const start = createSimulator(profile, before).read();
    expect(comparison(profile, start, after)).toEqual([
      { key: 'fault.active', before: 'E-HP', after: 'none', status: 'Cleared', tone: 'success' },
      { key: 'state.mode', before: 'standby', after: 'heating', status: 'Running', tone: 'success' },
      { key: 'evaporator_delta_k', before: '11.2 K', after: '5.1 K', status: '−6.1 K', tone: 'success' },
      { key: 'hp_bar', before: '24.0 bar', after: '21.5 bar', status: '−2.5 bar', tone: 'success' },
      { key: 'fan_rpm', before: '420 rpm', after: '780 rpm', status: '+360 rpm', tone: 'success' },
    ]);
    expect(verdict(profile, start, after)).toEqual({ cleared: true, title: 'E-HP cleared · ΔT 11.2 K → 5.1 K' });
    expect(comparison(profile, start, start)[2]).toMatchObject({ status: 'Unchanged', tone: 'attention' });
  });

  it('never reports a site-data line as stripped when nothing removed it', () => {
    expect(removalLabel([])).toEqual(['Kept', 'danger']);
    expect(removalLabel(['note_withheld'])).toEqual(['Withheld', 'attention']);
    expect(removalLabel(['wifi_password'])).toEqual(['Stripped', 'success']);
  });
});
