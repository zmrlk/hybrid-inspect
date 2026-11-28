import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CASE_IMAGE_MAX_BYTES, CaseImageSpec, DomainValidationError, checkCaseImage, parse, shareLocalCase, toSharedCase,
  type LocalCase, type SharedCase,
} from '../../../src/domain';

const shared = (JSON.parse(readFileSync('contracts/examples/case-1-heat-pump-fix-on-site.json', 'utf8')).SharedCase as SharedCase[])[0];
const local: LocalCase = { shared, rawPhotoKey: 'idb:photo:1', rawNote: 'Owner phone +48 600 000 000', localReview: null, masks: [], customerId: 'cust_1' };

describe('privacy boundary', () => {
  it('shares only the approved record of a local case', () => {
    expect(shareLocalCase(local)).toEqual(shared);
  });

  it('refuses a case that carries device-only fields', () => {
    expect(() => toSharedCase({ ...shared, rawNote: local.rawNote })).toThrow(DomainValidationError);
    expect(() => toSharedCase(local)).toThrow('unexpected field');
  });
});

describe('case image', () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff]);
  const image = parse(CaseImageSpec, { jpeg, width: 1280, height: 960, sha256: shared.payload.imageSha256 });

  it('accepts the approved image within the size budget', () => {
    expect(() => checkCaseImage(shared, image)).not.toThrow();
  });

  it('rejects an image that is not the approved one or too large', () => {
    expect(() => checkCaseImage(shared, { ...image, sha256: '0'.repeat(64) })).toThrow('sha256');
    expect(() => checkCaseImage(shared, { ...image, jpeg: new Uint8Array(CASE_IMAGE_MAX_BYTES + 1) })).toThrow('size budget');
  });
});
