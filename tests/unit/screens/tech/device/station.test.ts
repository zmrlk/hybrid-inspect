import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { FieldAction } from '../../../../../src/domain';
import { parseDeviceProfile } from '../../../../../src/domain/device-profile';
import { proposeCommands } from '../../../../../src/device/control';
import { createSimulator, parseServiceEffects } from '../../../../../src/device/simulator';
import type { Certification } from '../../../../../src/domain';
import {
  actionSteps, comparison, diagnosisReason, interlocks, prefixLabel, qualificationBadge, removalLabel, verdict,
} from '../../../../../src/screens/tech/device/station';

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

  it('explains the catalogue action with the approved readings and the action threshold', () => {
    const start = createSimulator(profile, before).read();
    expect(action.thresholds).toMatchObject([{ reading: 'sensor.evaporator_delta_k', op: 'lt', value: 8, unit: 'K' }]);
    expect(diagnosisReason(profile, start, action.thresholds)).toBe('ΔT 11.2 K (> 8.0 K) with E-HP and 420 rpm points to a blocked exchanger.');
    expect(diagnosisReason(profile, { ...start, 'sensor.evaporator_delta_k': '8.0' }, action.thresholds)).toBeNull();
    expect(diagnosisReason(profile, start, [])).toBeNull();
  });

  it('puts the safety step first and moves the current step with the confirmed work', () => {
    const states = (serviced: boolean, written: boolean) => actionSteps(action, serviced, written).map(s => s.state);
    const steps = actionSteps(action, false, false);
    expect(steps[0]).toEqual({ label: 'Switch off the unit and the main breaker', state: 'current', safety: true });
    expect(states(false, false)).toEqual(['current', 'todo', 'todo', 'todo', 'todo']);
    expect(states(true, false)).toEqual(['done', 'done', 'done', 'done', 'current']);
    expect(states(true, true)).toEqual(['done', 'done', 'done', 'done', 'done']);
  });

  it('shows the certificates the action needs and flags an expired one', () => {
    const sep: Certification = { kind: 'electrical', grade: 'E', scope: 'G1', number: 'SEP-E-1', validUntil: '2027-01-01', verifiedBy: null };
    expect(qualificationBadge(['electrical'], [sep], '2026-11-28')).toEqual({ text: 'SEP E · No F-gas', met: true });
    expect(qualificationBadge(['electrical'], [sep], '2027-01-02')).toEqual({ text: 'No valid SEP · No F-gas', met: false });
  });

  it('lowers ΔT only after the technician confirms the cleaned exchanger', () => {
    const s = createSimulator(profile, before);
    const [effect] = parseServiceEffects(JSON.parse(readFileSync('public/demo/devices/rb-hp-1.service.json', 'utf8')), profile);
    expect(effect.label).toBe('Outdoor exchanger cleaned');
    expect(s.service(effect, 'tech_01')).toEqual({ ok: true });
    expect(s.read()['sensor.evaporator_delta_k']).toBe('5.1');
    expect(s.journal.at(-2)).toMatchObject({ op: 'service', key: effect.actionId, value: 'tech_01', ok: true });
  });

  it('labels every read-only prefix of the profile briefly', () => {
    expect(profile.forbiddenWrites.map(prefixLabel)).toEqual([
      'Factory serial & model', 'Hours & dry-run evidence', 'Cut-out thresholds', 'F-gas loop', 'Customer Wi-Fi & GPS',
    ]);
    expect(prefixLabel({ prefix: 'other.', why: 'Kept as data.' })).toBe('Kept as data.');
  });
});
