import { describe, expect, it } from 'vitest';
import { FixtureGateway } from '../../src/lib/gateway/fixture';
import { parseLocalReview } from '../../src/lib/contracts.validate';

const image = new Blob([], { type: 'image/png' });
const gateway = new FixtureGateway(0);

describe('FixtureGateway', () => {
  it('picks the case from the note tag and marks the origin', async () => {
    const clean = await gateway.reviewLocally(image, 'pressure drop');
    expect(clean.origin).toBe('demo_fixture');
    expect(clean.data.privacy).toBe('CLEAN');
    expect((await gateway.reviewLocally(image, 'see #badge')).data.privacy).toBe('PERSONAL_DATA');
    expect((await gateway.reviewLocally(image, '#blurry')).data.photoCheck).toBe('BLURRY');
  });

  it('returns data that passes the boundary validator', async () => {
    for (const note of ['', '#badge', '#blurry']) {
      const { data } = await gateway.reviewLocally(image, note);
      expect(parseLocalReview(data)).toEqual(data);
    }
  });

  it('fails on the error tag', async () => {
    await expect(gateway.reviewLocally(image, 'x #error')).rejects.toThrow();
  });
});
