import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_REVIEW_SCHEMA, LocalReviewTimeoutError, PRESENCE_SCHEMA, PRIVACY_SCHEMA, localStatus, reviewLocally, reviewLocallyDetailed } from '../../../src/lib/ai/local';
import { OnDeviceUnavailableError } from '../../../src/lib/ai/onDevice';
import { InvalidModelOutputError } from '../../../src/lib/contracts.validate';
import { FIXTURE_REVIEWS } from '../../../src/lib/gateway/fixture';

const image = new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' });

interface FakeModel {
  prompts: unknown[][];
  promptOptions: unknown[];
}

function stubLanguageModel(reply: () => Promise<string>, availability = 'available', equipment = 'EQUIPMENT_VISIBLE', privacy = { personalData: 'NONE', items: [] as unknown[] }): FakeModel {
  const fake: FakeModel = { prompts: [], promptOptions: [] };
  setLanguageModel({
    availability: async () => availability,
    create: async () => ({
      prompt: (messages: unknown[], options: { responseConstraint?: unknown }) => {
        fake.prompts.push(messages);
        fake.promptOptions.push(options);
        if (options?.responseConstraint === PRESENCE_SCHEMA) return Promise.resolve(JSON.stringify({ equipment }));
        if (options?.responseConstraint === PRIVACY_SCHEMA) return Promise.resolve(JSON.stringify(privacy));
        return reply();
      },
      destroy: () => {},
    }),
  });
  return fake;
}

function setLanguageModel(value: unknown) {
  (window as { LanguageModel?: unknown }).LanguageModel = value;
}

let pixels: (w: number, h: number) => Uint8ClampedArray;

// A checkerboard is sharp and has no glare, so the measured check stays OK unless a test overrides it.
function checkerboard(w: number, h: number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.fill((((i % w) >> 3) + (Math.floor(i / w) >> 3)) % 2 ? 200 : 20, i * 4, i * 4 + 3);
  return data;
}

let fetchCalls: string[];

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

describe('reviewLocally', () => {
  it('returns a validated on-device review and passes the schema as responseConstraint', async () => {
    const fake = stubLanguageModel(async () => JSON.stringify(FIXTURE_REVIEWS.badge));
    const run = await reviewLocally(image, 'Compressor loses pressure');
    expect(run.origin).toBe('on_device');
    expect(run.data).toEqual(FIXTURE_REVIEWS.badge);
    expect(fake.promptOptions[0]).toEqual({ responseConstraint: LOCAL_REVIEW_SCHEMA });
  });

  it('never sends the image or the note anywhere but the local model', async () => {
    stubLanguageModel(async () => JSON.stringify(FIXTURE_REVIEWS.clean));
    await reviewLocally(image, 'secret note');
    expect(fetchCalls.filter((u) => !u.startsWith('data:'))).toEqual([]);
  });

  it('rejects invalid model JSON and keeps the raw text', async () => {
    stubLanguageModel(async () => '{"photoCheck":"OK","privacy":');
    const err = await reviewLocally(image, '').catch((e) => e);
    expect(err).toBeInstanceOf(InvalidModelOutputError);
    expect(err.raw).toBe('{"photoCheck":"OK","privacy":');
  });

  it('fails closed without the on-device API', async () => {
    await expect(reviewLocally(image, '')).rejects.toBeInstanceOf(OnDeviceUnavailableError);
    expect(fetchCalls).toEqual([]);
  });

  it('maps an unavailable model to OnDeviceUnavailableError', async () => {
    stubLanguageModel(async () => '{}', 'unavailable');
    await expect(reviewLocally(image, '')).rejects.toBeInstanceOf(OnDeviceUnavailableError);
  });

  it('times out instead of waiting forever', async () => {
    stubLanguageModel(() => new Promise(() => {}));
    await expect(reviewLocally(image, '', { timeoutMs: 50 })).rejects.toBeInstanceOf(LocalReviewTimeoutError);
  });

  it('propagates an aborted prompt as an error, not a review', async () => {
    stubLanguageModel(async () => {
      throw new DOMException('The operation was aborted.', 'AbortError');
    });
    await expect(reviewLocally(image, '')).rejects.toThrow('aborted');
  });

  it('turns placeholder strings in the card into null', async () => {
    const reply = { ...FIXTURE_REVIEWS.clean, card: { ...FIXTURE_REVIEWS.clean.card, serialNumber: 'null', workDone: ' N/A ' } };
    stubLanguageModel(async () => JSON.stringify(reply));
    const { data } = await reviewLocally(image, '');
    expect(data.card.serialNumber).toBeNull();
    expect(data.card.workDone).toBeNull();
    expect(data.card.equipment).toBe(FIXTURE_REVIEWS.clean.card.equipment);
  });

  it('ignores an `other` finding of the review when the privacy question finds nothing', async () => {
    const reply = { ...FIXTURE_REVIEWS.clean, privacy: 'PERSONAL_DATA', findings: [{ kind: 'other', description: 'Model HX-450 nameplate', cell: 'right' }] };
    stubLanguageModel(async () => JSON.stringify(reply));
    const { data } = await reviewLocally(image, '');
    expect(data.privacy).toBe('CLEAN');
    expect(data.findings).toEqual([]);
  });

  it('keeps an `other` finding when the privacy question confirms personal data', async () => {
    const reply = { ...FIXTURE_REVIEWS.clean, findings: [{ kind: 'other', description: 'sticky note', cell: 'bottom-left' }] };
    stubLanguageModel(async () => JSON.stringify(reply), 'available', 'EQUIPMENT_VISIBLE', { personalData: 'PRESENT', items: [{ kind: 'phone_number', cell: 'bottom-left' }] });
    const { data } = await reviewLocally(image, '');
    expect(data.privacy).toBe('PERSONAL_DATA');
    expect(data.findings.map((f) => f.kind)).toEqual(['other', 'phone_number']);
  });

  it('treats a concrete finding as personal data even when the model says CLEAN', async () => {
    stubLanguageModel(async () => JSON.stringify({ ...FIXTURE_REVIEWS.badge, privacy: 'CLEAN' }));
    expect((await reviewLocally(image, '')).data.privacy).toBe('PERSONAL_DATA');
  });

  it('hides personal values copied into finding descriptions', async () => {
    const reply = { ...FIXTURE_REVIEWS.badge, findings: [{ kind: 'phone_number', description: '+1 555 0100', cell: 'top-right' }] };
    stubLanguageModel(async () => JSON.stringify(reply));
    expect((await reviewLocally(image, '')).data.findings[0].description).toBe('[hidden]');
  });

  it('reports BLURRY and drops the serial when the pixels are not sharp, whatever the model says', async () => {
    pixels = (w, h) => new Uint8ClampedArray(w * h * 4).fill(128);
    stubLanguageModel(async () => JSON.stringify(FIXTURE_REVIEWS.clean));
    const { run, sources } = await reviewLocallyDetailed(image, '');
    expect(sources.model).toBe('OK');
    expect(sources.measured).toBe('BLURRY');
    expect(run.data.photoCheck).toBe('BLURRY');
    expect(run.data.card.serialNumber).toBeNull();
    expect(run.data.privacy).toBe('PERSONAL_DATA');
  });

  it('skips the presence question when the review identified the equipment', async () => {
    const fake = stubLanguageModel(async () => JSON.stringify(FIXTURE_REVIEWS.clean));
    const { sources } = await reviewLocallyDetailed(image, '');
    expect(sources.timings.presence).toBe(0);
    expect(fake.promptOptions.some((o) => (o as { responseConstraint?: unknown }).responseConstraint === PRESENCE_SCHEMA)).toBe(false);
  });

  it('reports each model call as it starts and ends, in order', async () => {
    stubLanguageModel(async () => JSON.stringify(FIXTURE_REVIEWS.clean));
    const calls: string[] = [];
    await reviewLocally(image, '', { onCall: (call, done) => calls.push(call + (done ? ' done' : ' start')) });
    expect(calls).toEqual(['review start', 'review done', 'privacy start', 'privacy done']);
  });

  it('reports SUBJECT_NOT_VISIBLE when the presence question finds no equipment', async () => {
    // The question is asked only when the review names no equipment, as for an empty stand.
    const empty = { ...FIXTURE_REVIEWS.clean, card: { ...FIXTURE_REVIEWS.clean.card, equipment: null, serialNumber: null } };
    stubLanguageModel(async () => JSON.stringify(empty), 'available', 'NO_EQUIPMENT');
    const { data } = await reviewLocally(image, '');
    expect(data.photoCheck).toBe('SUBJECT_NOT_VISIBLE');
  });

  it('blocks on personal data found only by the narrow privacy question', async () => {
    stubLanguageModel(async () => JSON.stringify(FIXTURE_REVIEWS.clean), 'available', 'EQUIPMENT_VISIBLE', {
      personalData: 'PRESENT',
      items: [{ kind: 'phone_number', cell: 'bottom-left' }],
    });
    const { data } = await reviewLocally(image, '');
    expect(data.privacy).toBe('PERSONAL_DATA');
    expect(data.findings).toEqual([{ kind: 'phone_number', description: 'found by the privacy check', cell: 'bottom-left' }]);
  });

  it('treats PRESENT without items as personal data', async () => {
    stubLanguageModel(async () => JSON.stringify(FIXTURE_REVIEWS.clean), 'available', 'EQUIPMENT_VISIBLE', { personalData: 'PRESENT', items: [] });
    expect((await reviewLocally(image, '')).data.privacy).toBe('PERSONAL_DATA');
  });

  it('tells the model about masks when reviewing a masked export', async () => {
    const fake = stubLanguageModel(async () => JSON.stringify(FIXTURE_REVIEWS.clean));
    await reviewLocally(image, '', { masked: true });
    expect(JSON.stringify(fake.prompts)).toContain('masked on purpose');
  });

  it('cuts a long note before prompting', async () => {
    const fake = stubLanguageModel(async () => JSON.stringify(FIXTURE_REVIEWS.clean));
    await reviewLocally(image, 'x'.repeat(5000));
    const prompt = JSON.stringify(fake.prompts[0]);
    expect(prompt).not.toContain('x'.repeat(601));
  });
});

describe('localStatus', () => {
  it('maps a throwing availability() to unavailable', async () => {
    setLanguageModel({ availability: async () => { throw new Error('boom'); } });
    expect(await localStatus()).toBe('unavailable');
  });
});
