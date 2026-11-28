import { afterEach, describe, expect, it, vi } from 'vitest';

const reviewLocally = vi.fn(async () => ({ data: {}, origin: 'on_device', ms: 1 }));
const masked = new WeakSet<Blob>();
vi.mock('../../../src/lib/ai/local', () => ({ reviewLocally, localStatus: vi.fn(), prepareLocalModel: vi.fn() }));
vi.mock('../../../src/lib/privacy/payload', () => ({ isMaskedExport: (b: Blob) => masked.has(b) }));

const { FirebaseGateway } = await import('../../../src/lib/gateway/firebase');
const gateway = new FirebaseGateway({ reviewInCloudWithConsent: vi.fn(), resolveWarranty: vi.fn() });

afterEach(() => reviewLocally.mockClear());

describe('FirebaseGateway.reviewLocally', () => {
  it('reviews an original photo in normal mode', async () => {
    await gateway.reviewLocally(new Blob(), 'note');
    expect(reviewLocally).toHaveBeenCalledWith(expect.any(Blob), 'note', { masked: false });
  });

  it('reviews a masked export in masked mode', async () => {
    const image = new Blob();
    masked.add(image);
    await gateway.reviewLocally(image, '');
    expect(reviewLocally).toHaveBeenCalledWith(image, '', { masked: true });
  });
});
