import { describe, expect, it, vi } from 'vitest';
import { InvalidModelOutputError } from '../../../src/lib/contracts.validate';
import { FIXTURE_REVIEWS } from '../../../src/lib/gateway/fixture';

// jsdom has no createImageBitmap; downscaling is covered by the on-device tests.
vi.mock('../../../src/lib/ai/local', async (actual) => ({
  ...(await actual<typeof import('../../../src/lib/ai/local')>()),
  downscale: async (image: Blob) => image,
}));

vi.mock('../../../src/lib/redaction/mask', () => ({
  applyMasks: vi.fn(async (image: Blob) => new Blob([await image.arrayBuffer()], { type: 'image/jpeg' })),
}));

const { ConsentRequiredError, grantCloudReviewConsent, recheckInCloudWithConsent, reviewInCloudWithConsent } = await import('../../../src/lib/cloud/review');
const { maskForCloud } = await import('../../../src/lib/privacy/payload');

const photo = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });

const fakeModel = (answer: unknown, inferenceSource = 'in_cloud') => ({
  generateContent: vi.fn(async (_request: unknown) => ({ response: { text: () => JSON.stringify(answer), inferenceSource } })),
});

describe('reviewInCloudWithConsent', () => {
  it('refuses without consent and never calls the model', async () => {
    const model = fakeModel(FIXTURE_REVIEWS.clean);
    await expect(reviewInCloudWithConsent(photo(), 'note', model as never)).rejects.toBeInstanceOf(ConsentRequiredError);
    expect(model.generateContent).not.toHaveBeenCalled();
  });

  it('refuses a different photo than the one consented to', async () => {
    grantCloudReviewConsent(photo());
    await expect(reviewInCloudWithConsent(photo(), 'note', fakeModel(FIXTURE_REVIEWS.clean) as never)).rejects.toBeInstanceOf(ConsentRequiredError);
  });

  it('returns the same LocalReview shape with origin in_cloud after consent', async () => {
    const image = photo();
    grantCloudReviewConsent(image);
    const model = fakeModel(FIXTURE_REVIEWS.badge);
    const run = await reviewInCloudWithConsent(image, 'Pump HX-450 leaks', model as never);
    expect(run).toMatchObject({ data: FIXTURE_REVIEWS.badge, origin: 'in_cloud' });
    const { contents } = model.generateContent.mock.calls[0][0] as unknown as { contents: { parts: { type: string; text?: string }[] }[] };
    expect(contents[0].parts.map((p) => p.type)).toEqual(['inlineData', 'text']);
    expect(contents[0].parts[1].text).toContain('Pump HX-450 leaks');
    expect(run.bytesSent).toBe(new TextEncoder().encode(JSON.stringify({ contents })).length);
  });

  it('rejects an answer that did not run in the cloud', async () => {
    const image = photo();
    grantCloudReviewConsent(image);
    await expect(reviewInCloudWithConsent(image, '', fakeModel(FIXTURE_REVIEWS.clean, 'on_device') as never)).rejects.toBeInstanceOf(InvalidModelOutputError);
  });

  it('rejects an answer outside the contract', async () => {
    const image = photo();
    grantCloudReviewConsent(image);
    await expect(reviewInCloudWithConsent(image, '', fakeModel({ photoCheck: 'GREAT' }) as never)).rejects.toBeInstanceOf(InvalidModelOutputError);
  });
});

describe('recheckInCloudWithConsent', () => {
  const box = { x: 1, y: 1, width: 2, height: 2 };

  it('re-checks the export of a consented photo with the masked prompt', async () => {
    const original = photo();
    grantCloudReviewConsent(original);
    const exported = await maskForCloud(original, [box]);
    const model = fakeModel(FIXTURE_REVIEWS.clean);
    const run = await recheckInCloudWithConsent(exported, model as never);
    expect(run.origin).toBe('in_cloud');
    const { contents } = model.generateContent.mock.calls[0][0] as unknown as { contents: { parts: { text?: string }[] }[] };
    expect(contents[0].parts[1].text).toContain('Solid black rectangles are areas the technician masked on purpose');
  });

  it('refuses the export of a photo nobody consented to send, before any network call', async () => {
    const exported = await maskForCloud(photo(), [box]);
    const model = fakeModel(FIXTURE_REVIEWS.clean);
    await expect(recheckInCloudWithConsent(exported, model as never)).rejects.toBeInstanceOf(ConsentRequiredError);
    expect(model.generateContent).not.toHaveBeenCalled();
  });

  it('refuses a consented photo that is not a masked export', async () => {
    const original = photo();
    grantCloudReviewConsent(original);
    await expect(recheckInCloudWithConsent(original, fakeModel(FIXTURE_REVIEWS.clean) as never)).rejects.toBeInstanceOf(ConsentRequiredError);
  });
});
