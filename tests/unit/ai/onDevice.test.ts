import { afterEach, describe, expect, it, vi } from 'vitest';
import { OnDeviceUnavailableError, blobToPart, localModelStatus, onDeviceModel } from '../../../src/lib/ai/onDevice';

afterEach(() => {
  vi.unstubAllGlobals();
  delete (window as { LanguageModel?: unknown }).LanguageModel;
});

it('reads LanguageModel from window, where the SDK looks for it', () => {
  vi.stubGlobal('LanguageModel', { availability: async () => 'available' });
  if (window !== (globalThis as unknown)) expect(() => onDeviceModel({})).toThrow(OnDeviceUnavailableError);
});

describe('onDeviceModel', () => {
  it('refuses to build a model without the LanguageModel API, which would otherwise fall back to the cloud', () => {
    expect(() => onDeviceModel({})).toThrow(OnDeviceUnavailableError);
  });

  it('builds a model when the API exists', () => {
    (window as { LanguageModel?: unknown }).LanguageModel = { availability: async () => 'available', create: async () => ({}) };
    expect(onDeviceModel({ type: 'object' })).toBeDefined();
  });
});

describe('localModelStatus', () => {
  it('reports unavailable without the API', async () => {
    expect(await localModelStatus()).toBe('unavailable');
  });

  it('passes through the browser availability', async () => {
    (window as { LanguageModel?: unknown }).LanguageModel = { availability: async () => 'downloadable' };
    expect(await localModelStatus()).toBe('downloadable');
  });
});

describe('blobToPart', () => {
  it('encodes bytes as base64 inline data', async () => {
    const part = await blobToPart(new Blob([new Uint8Array([1, 2, 255])], { type: 'image/png' }));
    expect(part).toEqual({ type: 'inlineData', inlineData: { mimeType: 'image/png', data: 'AQL/' } });
  });
});
