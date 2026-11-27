import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DevicePackSpec, parse, type DevicePack } from '../../../../src/domain';
import { latestPacks, matchPack } from '../../../../src/domain/packs/match';

const load = (file: string): DevicePack =>
  parse(DevicePackSpec, (JSON.parse(readFileSync(`contracts/examples/${file}`, 'utf8')) as { DevicePack: unknown[] }).DevicePack[0]);

const heatPump = load('case-1-heat-pump-fix-on-site.json');
const espresso = load('case-2-espresso-fix-on-site.json');
const pump = load('case-3-industrial-pump-stop.json');
const registry = [heatPump, espresso, pump];

describe('matchPack', () => {
  it.each([
    ['AW-9', 'AW9-25-1182', heatPump],
    ['Duo 2', 'BD2-24-0457', espresso],
    ['HX-850', 'HX850-26-0186', pump],
  ])('nameplate %s / %s finds its pack', (model, serialNumber, pack) => {
    expect(matchPack(registry, { model, serialNumber })).toEqual({ status: 'matched', pack, model, source: 'nameplate' });
  });

  it('ignores OCR spacing, dashes and case in the model', () => {
    const r = matchPack(registry, { model: 'hx 850', serialNumber: 'HX850-26-0186' });
    expect(r).toMatchObject({ status: 'matched', pack: pump, model: 'HX-850' });
  });

  it('uses the technician correction instead of a misread model', () => {
    const r = matchPack(registry, { model: 'AW-8', manualModel: 'AW-9', serialNumber: 'AW9-25-1182' });
    expect(r).toMatchObject({ status: 'matched', pack: heatPump, source: 'manual' });
  });

  it('does not match an unknown model', () => {
    expect(matchPack(registry, { model: 'ZX-1', serialNumber: 'ZX1-25-0001' })).toEqual({ status: 'needs_input', reason: 'unknown_model', candidates: [] });
  });

  it('asks for the model when the nameplate has none, offering packs of the family', () => {
    expect(matchPack(registry, { family: 'espresso_machine', model: '  ', serialNumber: 'BD2-24-0457' }))
      .toEqual({ status: 'needs_input', reason: 'unknown_model', candidates: [espresso] });
  });

  it('does not match without a serial number', () => {
    expect(matchPack(registry, { model: 'AW-9', serialNumber: null })).toEqual({ status: 'needs_input', reason: 'missing_serial', candidates: [heatPump] });
  });

  it('does not match a serial outside the pack pattern', () => {
    expect(matchPack(registry, { model: 'HX-850', serialNumber: 'AW9-25-1182' })).toMatchObject({ status: 'needs_input', reason: 'serial_mismatch' });
  });

  it('does not match when two packs accept the same model and serial', () => {
    const rival: DevicePack = { ...pump, id: 'pack_halvorn_hx_eu', serialPattern: '^HX\\d+-' };
    expect(matchPack([...registry, rival], { model: 'HX-850', serialNumber: 'HX850-26-0186' }))
      .toEqual({ status: 'needs_input', reason: 'ambiguous', candidates: [pump, rival] });
  });

  it('filters by family when given', () => {
    expect(matchPack(registry, { family: 'heat_pump', model: 'HX-850', serialNumber: 'HX850-26-0186' })).toMatchObject({ reason: 'unknown_model' });
  });

  it('treats a malformed serial pattern as no match', () => {
    const broken: DevicePack = { ...heatPump, serialPattern: '^AW9-(' };
    expect(matchPack([broken], { model: 'AW-9', serialNumber: 'AW9-25-1182' })).toMatchObject({ reason: 'serial_mismatch' });
  });

  it('uses the newest version of a pack', () => {
    const v2: DevicePack = { ...pump, version: '2', models: ['HX-450'] };
    const v10: DevicePack = { ...pump, version: '10' };
    expect(latestPacks([pump, v10, v2])).toEqual([v10]);
    expect(matchPack([pump, v2], { model: 'HX-850', serialNumber: 'HX850-26-0186' })).toMatchObject({ reason: 'unknown_model' });
  });
});
