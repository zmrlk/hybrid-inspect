import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_REVIEW_SCHEMA, LocalReviewTimeoutError, localStatus, reviewLocally } from '../../../src/lib/ai/local';
import { OnDeviceUnavailableError } from '../../../src/lib/ai/onDevice';
import { InvalidModelOutputError } from '../../../src/lib/contracts.validate';
import { FIXTURE_REVIEWS } from '../../../src/lib/gateway/fixture';

const image = new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' });

interface FakeModel {
  prompts: unknown[][];
  promptOptions: unknown[];
}

function stubLanguageModel(reply: () => Promise<string>, availability = 'available'): FakeModel {
  const fake: FakeModel = { prompts: [], promptOptions: [] };
  setLanguageModel({
    availability: async () => availability,
    create: async () => ({
      prompt: (messages: unknown[], options: unknown) => {
        fake.prompts.push(messages);
        fake.promptOptions.push(options);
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

let fetchCalls: string[];

beforeEach(() => {
  fetchCalls = [];
  const realFetch = globalThis.fetch;
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    fetchCalls.push(String(input instanceof Request ? input.url : input));
    return realFetch(input, init);
  });
  vi.stubGlobal('createImageBitmap', async () => ({ width: 800, height: 600, close: () => {} }));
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
    await expect(reviewLocally(image, '', 50)).rejects.toBeInstanceOf(LocalReviewTimeoutError);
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

  it('treats any finding as personal data even when the model says CLEAN', async () => {
    stubLanguageModel(async () => JSON.stringify({ ...FIXTURE_REVIEWS.badge, privacy: 'CLEAN' }));
    expect((await reviewLocally(image, '')).data.privacy).toBe('PERSONAL_DATA');
  });

  it('hides personal values copied into finding descriptions', async () => {
    const reply = { ...FIXTURE_REVIEWS.badge, findings: [{ kind: 'phone_number', description: '+1 555 0100', cell: 'top-right' }] };
    stubLanguageModel(async () => JSON.stringify(reply));
    expect((await reviewLocally(image, '')).data.findings[0].description).toBe('[hidden]');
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
