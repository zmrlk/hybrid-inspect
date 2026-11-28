import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OnDeviceUnavailableError } from '../../../../src/lib/ai/onDevice';
import { measurePhoto } from '../../../../src/lib/ai/photoQuality';
import { confirmIdentifier, readPartCode } from '../../../../src/lib/ai/prompts/part-code';
import { InvalidModelOutputError } from '../../../../src/lib/contracts.validate';

vi.mock('../../../../src/lib/ai/photoQuality', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../../src/lib/ai/photoQuality')>(),
  measurePhoto: vi.fn(),
}));

const image = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });
const clear = {
  errorCode: { status: 'readable', value: 'E07' },
  partNumber: { status: 'readable', value: 'BRV-GSK-58' },
};

function localReply(text: string) {
  const prompt = vi.fn().mockResolvedValue(text);
  vi.stubGlobal('LanguageModel', { availability: async () => 'available', create: async () => ({ prompt, destroy() {} }) });
  return prompt;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('createImageBitmap', async () => ({ width: 64, height: 64, close() {} }));
  vi.mocked(measurePhoto).mockResolvedValue({ sharpness: 300, glare: { area: 0, edgeContrast: 0 } });
  const fetch = globalThis.fetch;
  vi.stubGlobal('fetch', vi.fn((url: RequestInfo | URL, init?: RequestInit) => {
    if (!String(url).startsWith('data:')) throw new Error('Unexpected network request');
    return fetch(url, init);
  }));
});

afterEach(() => vi.unstubAllGlobals());

describe('local display and part review', () => {
  it('returns both exact suggestions from one guarded inference without a network request', async () => {
    const prompt = localReply(JSON.stringify(clear));
    const run = await readPartCode(image, ['BRV-GSK-58']);
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(run).toMatchObject({
      origin: 'on_device', measured: 'OK', data: {
        errorCode: { status: 'readable', suggestion: 'E07' },
        partNumber: { status: 'readable', suggestion: 'BRV-GSK-58' },
      },
    });
  });

  it('discards both suggestions when pixel measurements detect glare', async () => {
    localReply(JSON.stringify(clear));
    vi.mocked(measurePhoto).mockResolvedValue({ sharpness: 300, glare: { area: 0.1, edgeContrast: 10 } });
    const run = await readPartCode(image, ['BRV-GSK-58']);
    expect(run.measured).toBe('NAMEPLATE_UNREADABLE');
    expect(run.data).toEqual({
      errorCode: { status: 'uncertain', suggestion: null }, partNumber: { status: 'uncertain', suggestion: null },
    });
  });

  it.each([
    ['readable', 'BRV-GS'], ['uncertain', 'BRV-GSK'], ['uncertain', null], ['readable', 'BRV-'], ['readable', 'BRV-?58'],
    ['absent', 'BRV-GSK-58'], ['readable', 'unknown'],
  ])('withholds an incomplete or conflicting part reading (%s, %s) independently of the code', async (status, value) => {
    localReply(JSON.stringify({ ...clear, partNumber: { status, value } }));
    const { data } = await readPartCode(image, ['BRV-GSK-58']);
    expect(data.partNumber).toEqual({ status: 'uncertain', suggestion: null });
    expect(data.errorCode.suggestion).toBe('E07');
  });

  it('lets the technician enter the inspected characters locally with independent provenance', async () => {
    const prompt = localReply(JSON.stringify({
      errorCode: { status: 'absent', value: null }, partNumber: { status: 'uncertain', value: 'P-0I' },
    }));
    const { data } = await readPartCode(image, ['BRV-GSK-58']);
    expect(data.errorCode.status).toBe('absent');
    expect(data.partNumber.suggestion).toBeNull();
    const calls = vi.mocked(fetch).mock.calls.length;
    expect(confirmIdentifier('partNumber', ' P-O1 ')).toEqual({ value: 'P-O1', origin: 'manual' });
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(calls);
    expect(() => confirmIdentifier('partNumber', 'P-?1')).toThrow(RangeError);
    expect(() => confirmIdentifier('errorCode', 'E'.repeat(13))).toThrow(RangeError);
  });

  it.each(['{', 'null', '{}', JSON.stringify({ ...clear, errorCode: { status: 'maybe', value: 'E7' } })])(
    'fails closed on invalid model output', async (reply) => {
      localReply(reply);
      await expect(readPartCode(image, ['BRV-GSK-58'])).rejects.toBeInstanceOf(InvalidModelOutputError);
    },
  );

  it('stops before processing the image if Nano is unavailable', async () => {
    vi.stubGlobal('LanguageModel', undefined);
    await expect(readPartCode(image, ['BRV-GSK-58'])).rejects.toBeInstanceOf(OnDeviceUnavailableError);
    expect(measurePhoto).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
});
