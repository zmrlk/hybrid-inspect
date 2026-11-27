import { describe, expect, it } from 'vitest';
import { filterReview, materialHash } from '../../../src/lib/drafts/activeCaseDraft';
import type { LocalReview } from '../../../src/lib/contracts';

const card = { equipment: null, serialNumber: null, symptom: null, workDone: null, nextStep: null, severity: null };

describe('stored review', () => {
  it('keeps the kind of a finding but not the value read from the photo', () => {
    const review: LocalReview = {
      photoCheck: 'OK', privacy: 'PERSONAL_DATA', card,
      findings: [{ kind: 'phone_number', description: 'Sticker with +48 600 000 000 and Jan Testowy', cell: 'top' }],
    };
    const stored = filterReview(review)!;
    expect(stored.findings[0]).toEqual({ kind: 'phone_number', description: 'Sticker with [hidden] and [hidden]', cell: 'top' });
    expect(JSON.stringify(stored)).not.toMatch(/600|Testowy/);
    expect(review.findings[0].description).toContain('600');
  });

  it('stores no review when there is none', () => {
    expect(filterReview(null)).toBeNull();
  });
});

describe('material hash', () => {
  const base = { rawPhoto: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }), note: 'Fan noise', masks: [] };

  it('is stable for the same photo, note and masks', async () => {
    expect(await materialHash(base)).toBe(await materialHash({ ...base, rawPhoto: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }) }));
  });

  it('changes when the photo, note or masks change', async () => {
    const h = await materialHash(base);
    expect(await materialHash({ ...base, rawPhoto: new Blob([new Uint8Array([1, 2, 4])], { type: 'image/jpeg' }) })).not.toBe(h);
    expect(await materialHash({ ...base, note: 'Fan noise.' })).not.toBe(h);
    expect(await materialHash({ ...base, masks: [{ x: 0, y: 0, width: 1, height: 1 }] })).not.toBe(h);
    expect(await materialHash({ ...base, rawPhoto: null })).not.toBe(h);
  });
});
