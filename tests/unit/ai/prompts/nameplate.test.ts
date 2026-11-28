import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DevicePackSpec, parse, type DevicePack } from '../../../../src/domain';
import { OnDeviceUnavailableError } from '../../../../src/lib/ai/onDevice';
import {
  NAMEPLATE_SCHEMA, matchNameplate, parseNameplate, readNameplate, retakeReasons, type NameplateRead,
} from '../../../../src/lib/ai/prompts/nameplate';
import { InvalidModelOutputError } from '../../../../src/lib/contracts.validate';

const load = (file: string): DevicePack =>
  parse(DevicePackSpec, (JSON.parse(readFileSync(`contracts/examples/${file}`, 'utf8')) as { DevicePack: unknown[] }).DevicePack[0]);
const registry = [
  load('case-1-heat-pump-fix-on-site.json'),
  load('case-2-espresso-fix-on-site.json'),
  load('case-3-industrial-pump-stop.json'),
];

const image = new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' });
const readable: NameplateRead = {
  nameplate: 'READABLE', manufacturer: 'Halvorn', model: 'AW-9', serialNumber: 'AW9-25-1182', errorCode: 'E07', phoneInFrame: false,
};

const checkerboard = (w: number, h: number) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.fill((((i % w) >> 3) + (Math.floor(i / w) >> 3)) % 2 ? 200 : 20, i * 4, i * 4 + 3);
  return data;
};
const flat = (w: number, h: number) => new Uint8ClampedArray(w * h * 4).fill(120);

let pixels: (w: number, h: number) => Uint8ClampedArray;
let fetchCalls: string[];
let options: unknown[];

function stubModel(reply: unknown) {
  options = [];
  (window as { LanguageModel?: unknown }).LanguageModel = {
    availability: async () => 'available',
    create: async () => ({
      prompt: (_messages: unknown, o: unknown) => {
        options.push(o);
        return Promise.resolve(JSON.stringify(reply));
      },
      destroy: () => {},
    }),
  };
}

beforeEach(() => {
  pixels = checkerboard;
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
      return { drawImage: () => {}, getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: pixels(w, h) }) };
    }
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete (window as { LanguageModel?: unknown }).LanguageModel;
});

describe('readNameplate', () => {
  it('reads a sharp nameplate on the device and leads to the right pack without any request', async () => {
    stubModel(readable);
    const run = await readNameplate(image);
    expect(run.origin).toBe('on_device');
    expect(run.data).toEqual(readable);
    expect(options[0]).toEqual({ responseConstraint: NAMEPLATE_SCHEMA });
    expect(retakeReasons(run.data, run.measured)).toEqual([]);
    expect(matchNameplate(registry, run.data)).toMatchObject({ status: 'matched', pack: registry[0], source: 'nameplate' });
    expect(fetchCalls.filter((u) => !u.startsWith('data:'))).toEqual([]);
  });

  it('drops every guessed field from a blurred photo and asks for a retake', async () => {
    pixels = flat;
    stubModel({ ...readable, manufacturer: 'Invented Pumps', model: 'Model 40-400' });
    const run = await readNameplate(image);
    expect(run.measured).toBe('BLURRY');
    expect(run.data).toMatchObject({ manufacturer: null, model: null, serialNumber: null, errorCode: null });
    expect(retakeReasons(run.data, run.measured)).toEqual(['blurry', 'no_model', 'no_serial']);
    expect(matchNameplate(registry, run.data)).toMatchObject({ status: 'needs_input', reason: 'unknown_model' });
  });

  it('fails closed without Gemini Nano: no model call, no request', async () => {
    await expect(readNameplate(image)).rejects.toBeInstanceOf(OnDeviceUnavailableError);
    expect(fetchCalls).toEqual([]);
  });
});

describe('retakeReasons', () => {
  it('asks for a retake when the customer phone is in the frame', () => {
    expect(retakeReasons({ ...readable, phoneInFrame: true })).toEqual(['phone_in_frame']);
  });

  it('asks for the missing serial', () => {
    expect(retakeReasons({ ...readable, serialNumber: null })).toEqual(['no_serial']);
  });

  it('reports a photo without a nameplate', () => {
    expect(retakeReasons({ ...readable, nameplate: 'NOT_VISIBLE', model: null, serialNumber: null })).toEqual(['no_nameplate']);
  });

  it('reports glare as unreadable', () => {
    expect(retakeReasons(readable, 'NAMEPLATE_UNREADABLE')).toEqual(['unreadable']);
  });
});

describe('matchNameplate', () => {
  it('uses the technician correction of the serial and the model', () => {
    const misread = { ...readable, model: 'AW-8', serialNumber: 'AW9-25-1I82' };
    expect(matchNameplate(registry, misread)).toMatchObject({ status: 'needs_input', reason: 'unknown_model' });
    expect(matchNameplate(registry, misread, { model: 'AW-9', serialNumber: 'AW9-25-1182' }))
      .toMatchObject({ status: 'matched', pack: registry[0], source: 'manual' });
  });
});

describe('parseNameplate', () => {
  it('turns placeholder strings into null', () => {
    expect(parseNameplate(JSON.stringify({ ...readable, errorCode: 'none', serialNumber: ' null ' })))
      .toEqual({ ...readable, errorCode: null, serialNumber: null });
  });

  it('rejects output that does not match the schema and keeps the raw text', () => {
    const raw = JSON.stringify({ ...readable, nameplate: 'MAYBE' });
    const err = (() => { try { parseNameplate(raw); } catch (e) { return e; } })() as InvalidModelOutputError;
    expect(err).toBeInstanceOf(InvalidModelOutputError);
    expect(err.raw).toBe(raw);
    expect(() => parseNameplate('{')).toThrow(InvalidModelOutputError);
    expect(() => parseNameplate(JSON.stringify({ ...readable, model: 9 }))).toThrow(InvalidModelOutputError);
  });
});

describe('nameplate cell', () => {
  const base = { nameplate: 'READABLE', manufacturer: 'Tavmelby', model: 'AW-9', serialNumber: 'AW9-25-1182', errorCode: null, phoneInFrame: false };

  it('keeps a grid cell and treats a missing or unknown one as absent', () => {
    expect(parseNameplate(JSON.stringify({ ...base, cell: 'right' })).cell).toBe('right');
    expect(parseNameplate(JSON.stringify(base)).cell).toBeUndefined();
    expect(parseNameplate(JSON.stringify({ ...base, cell: 'middle' })).cell).toBeUndefined();
    expect(parseNameplate(JSON.stringify({ ...base, cell: null })).cell).toBeUndefined();
  });

  it('asks the model for the cell without making it required', () => {
    expect(Object.keys(NAMEPLATE_SCHEMA.properties)).toContain('cell');
    expect(NAMEPLATE_SCHEMA.required).not.toContain('cell');
  });
});

