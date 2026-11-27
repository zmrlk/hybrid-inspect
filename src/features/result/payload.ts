import type { ApprovedPayload, ServiceCard } from '../../lib/contracts';

const PAYLOAD_VERSION = 'ui-1';

// TODO(MOJE-149): replace with track A's payload builder (allowed fields, material version, masked image).
export async function buildPayload(card: ServiceCard, image: Blob): Promise<ApprovedPayload> {
  const digest = await crypto.subtle.digest('SHA-256', await image.arrayBuffer());
  const imageSha256 = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return { version: PAYLOAD_VERSION, card: { ...card }, image, imageSha256, approvedAt: new Date().toISOString(), privacyCheck: 'model_clean' };
}
