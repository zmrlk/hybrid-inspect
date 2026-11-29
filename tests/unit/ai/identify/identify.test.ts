import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DevicePackSpec, FieldActionSpec, parse, type DevicePack, type FieldAction } from '../../../../src/domain';
import { matchPack } from '../../../../src/domain/packs/match';
import {
  actionCode, faultFromCode, faultSchema, packActions, packForCard, packModels, parseFault, pickFault,
} from '../../../../src/ai/identify/fault';
import { applyNameplate, cleanSerial, serialFromNameplate } from '../../../../src/ai/identify/serial';
import { OnDeviceUnavailableError } from '../../../../src/lib/ai/onDevice';
import { InvalidModelOutputError } from '../../../../src/lib/contracts.validate';
import type { ServiceCard } from '../../../../src/lib/contracts';

const pack = (dir: string) => JSON.parse(readFileSync(`public/demo/${dir}/pack.json`, 'utf8')) as { DevicePack: unknown[]; FieldAction: unknown[] };
const dirs = ['heat-pump', 'espresso', 'halvorn', 'washer'];
const packs: DevicePack[] = dirs.flatMap(d => pack(d).DevicePack.map(p => parse(DevicePackSpec, p)));
const actions: FieldAction[] = dirs.flatMap(d => pack(d).FieldAction.map(a => parse(FieldActionSpec, a)));
const aw9 = packs.find(p => p.id === 'pack_aurel_aw')!;
const aw9Actions = packActions(actions, aw9);

const card: ServiceCard = { equipment: 'AW-9', serialNumber: null, symptom: null, workDone: null, nextStep: null, severity: null };
const image = new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' });

let fetchCalls: string[];
let prompts: unknown[];
function stubModel(reply: unknown) {
  prompts = [];
  (window as { LanguageModel?: unknown }).LanguageModel = {
    availability: async () => 'available',
    create: async () => ({
      prompt: (messages: unknown, options: unknown) => { prompts.push({ messages, options }); return Promise.resolve(JSON.stringify(reply)); },
      destroy: () => {},
    }),
  };
}

beforeEach(() => {
  fetchCalls = [];
  const realFetch = globalThis.fetch;
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    fetchCalls.push(String(input instanceof Request ? input.url : input));
    return realFetch(input, init);
  });
  vi.stubGlobal('createImageBitmap', async () => ({ width: 800, height: 600, close: () => {} }));
  vi.stubGlobal('OffscreenCanvas', class {
    constructor(public width: number, public height: number) {}
    getContext() {
      return {
        drawImage: () => {},
        getImageData: (_x: number, _y: number, w: number, h: number) => {
          const data = new Uint8ClampedArray(w * h * 4);
          for (let i = 0; i < w * h; i++) data.fill((((i % w) >> 3) + (Math.floor(i / w) >> 3)) % 2 ? 200 : 20, i * 4, i * 4 + 3);
          return { data };
        },
      };
    }
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete (window as { LanguageModel?: unknown }).LanguageModel;
});

describe('pack for the card', () => {
  it('keeps the case going on the model alone while the serial is missing', () => {
    expect(packForCard(matchPack(packs, { model: 'AW-9', serialNumber: null }))).toBe(aw9);
    expect(packForCard(matchPack(packs, { model: 'AW-9', serialNumber: 'AW9-25-1182' }))).toBe(aw9);
  });

  it('asks for the device when the model is unknown', () => {
    expect(packForCard(matchPack(packs, { model: null, serialNumber: null }))).toBeNull();
    expect(packForCard(matchPack(packs, { model: 'XYZ-1', serialNumber: null }))).toBeNull();
  });

  it('lists every model of every pack for the manual pick', () => {
    expect(packModels(packs).map(m => m.model)).toEqual(expect.arrayContaining(['AW-9', 'Duo 2', 'HX-850']));
  });

  it('suggests only approved actions of that pack', () => {
    expect(aw9Actions.map(a => a.id)).toEqual(['fa_aw9_clean_hx', 'fa_aw9_replace_fan', 'fa_aw9_clear_condensate']);
    expect(packActions(actions, null)).toEqual([]);
  });
});

describe('fault from the code', () => {
  it('reads the code the manual quote opens with', () => {
    expect(aw9Actions.map(actionCode)).toEqual(['E-HP', 'E-FN', null]);
  });

  it('finds the action from the display code or the note, with any spacing', () => {
    expect(faultFromCode(aw9Actions, 'E-HP', null)?.id).toBe('fa_aw9_clean_hx');
    expect(faultFromCode(aw9Actions, null, 'High pressure error ehp after 20 minutes')?.id).toBe('fa_aw9_clean_hx');
    expect(faultFromCode(aw9Actions, null, 'Fan stuck, E-FN on the display')?.id).toBe('fa_aw9_replace_fan');
  });

  it('leaves the choice open when no code or two codes match', () => {
    expect(faultFromCode(aw9Actions, null, 'Ice at the base')).toBeNull();
    expect(faultFromCode(aw9Actions, 'E-HP', 'also E-FN')).toBeNull();
  });
});

describe('washer Velqorvex WV-7', () => {
  const wv7 = packs.find(p => p.id === 'pack_velq_wv')!;
  const wv7Actions = packActions(actions, wv7);
  const cases = JSON.parse(readFileSync('public/demo/washer/cases.json', 'utf8')) as { id: string; note: string; expectedCard: ServiceCard }[];

  it('identifies the pack from the model, with or without the serial', () => {
    expect(packForCard(matchPack(packs, { model: 'WV-7', serialNumber: 'WV7-25-04417' }))).toBe(wv7);
    expect(packForCard(matchPack(packs, { model: 'WV-7', serialNumber: null }))).toBe(wv7);
  });

  it('points each display code at the first manual action for it', () => {
    const byCase = Object.fromEntries(cases.map(c => [c.id, faultFromCode(wv7Actions, null, c.note)?.id ?? null]));
    // E51 has no approved action: the electrical stop rule decides in Decision, not a suggestion here.
    expect(byCase).toEqual({ 'wv-01': 'fa_wv7_clean_drain_filter', 'wv-02': 'fa_wv7_replace_brushes', 'wv-03': null });
  });

  it('fills the serial later from a second nameplate photo', () => {
    const later = applyNameplate({ ...card, equipment: 'WV-7' }, { model: 'WV-7', serialNumber: 'S/N WV7-25-04417' });
    expect(matchPack(packs, { model: later!.equipment, serialNumber: later!.serialNumber })).toMatchObject({ status: 'matched', pack: wv7 });
  });
});

describe('fault from the on-device model', () => {
  it('picks an approved id on the device without any request', async () => {
    stubModel({ actionId: 'fa_aw9_clear_condensate', confidence: 'LIKELY' });
    const run = await pickFault(image, 'Ice at the base of the unit', aw9Actions);
    expect(run).toMatchObject({ origin: 'on_device', data: { actionId: 'fa_aw9_clear_condensate', confidence: 'LIKELY' } });
    expect((prompts[0] as { options: unknown }).options).toEqual({ responseConstraint: faultSchema(aw9Actions) });
    expect(fetchCalls.filter(u => !u.startsWith('data:'))).toEqual([]);
  });

  it('reports no match and rejects ids outside the pack', () => {
    expect(parseFault('{"actionId":"NONE","confidence":"POSSIBLE"}', aw9Actions)).toEqual({ actionId: null, confidence: 'POSSIBLE' });
    expect(() => parseFault('{"actionId":"fa_bd2_group_gasket","confidence":"LIKELY"}', aw9Actions)).toThrow(InvalidModelOutputError);
    expect(() => parseFault('{"actionId":"fa_aw9_clean_hx","confidence":"SURE"}', aw9Actions)).toThrow(InvalidModelOutputError);
  });

  it('fails before any request without Gemini Nano', async () => {
    await expect(pickFault(image, '', aw9Actions)).rejects.toBeInstanceOf(OnDeviceUnavailableError);
    expect(fetchCalls.filter(u => !u.startsWith('data:'))).toEqual([]);
  });
});

describe('serial number later', () => {
  it('drops the printed label Gemini Nano copies with the serial', () => {
    for (const raw of ['S/N AW9-25-1182', 'SN: AW9-25-1182', 'Serial No. AW9-25-1182', 'AW9-25-1182']) expect(cleanSerial(raw)).toBe('AW9-25-1182');
    expect(cleanSerial('SNX-2041')).toBe('SNX-2041');
    expect(cleanSerial(null)).toBeNull();
  });

  it('fills the serial and keeps a model the technician set', () => {
    expect(applyNameplate(card, { model: 'AW 9 outdoor', serialNumber: 'AW9-25-1182' })).toEqual({ ...card, serialNumber: 'AW9-25-1182' });
    expect(applyNameplate({ ...card, equipment: null }, { model: 'AW-9', serialNumber: 'AW9-25-1182' })).toMatchObject({ equipment: 'AW-9' });
    expect(applyNameplate(card, { model: 'AW-9', serialNumber: null })).toBeNull();
  });

  it('reads a second nameplate photo on the device and the pack matches again', async () => {
    stubModel({ nameplate: 'READABLE', manufacturer: 'Tavmelby', model: 'AW-9', serialNumber: 'AW9-25-1182', errorCode: null, phoneInFrame: false, cell: 'center' });
    const next = await serialFromNameplate(card, image);
    expect(next?.serialNumber).toBe('AW9-25-1182');
    expect(matchPack(packs, { model: next!.equipment, serialNumber: next!.serialNumber })).toMatchObject({ status: 'matched', pack: aw9 });
    expect(fetchCalls.filter(u => !u.startsWith('data:'))).toEqual([]);
  });
});
