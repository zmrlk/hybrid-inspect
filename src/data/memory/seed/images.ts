import type { DemoSeed } from '../../repository';
import manifest from './images/manifest.json';

const exportsByPath = import.meta.glob<string>('./images/*.jpg', { eager: true, query: '?inline', import: 'default' });

/** Only the approved JPEG is bundled. Raw walkthrough inputs never enter a case or its image document. */
export function attachWalkthroughImages(seed: DemoSeed): void {
  seed.caseImages = {};
  for (const record of seed.cases ?? []) {
    const meta = manifest[record.id as keyof typeof manifest];
    const url = exportsByPath['./images/' + record.id + '.jpg'];
    const prefix = 'data:image/jpeg;base64,';
    if (!meta || !url?.startsWith(prefix)) throw new Error('Missing approved image for ' + record.id);
    const jpeg = Uint8Array.from(atob(url.slice(prefix.length)), char => char.charCodeAt(0));
    seed.caseImages[record.id] = { jpeg, width: meta.width, height: meta.height, sha256: meta.sha256 };
    record.payload.imageStored = true;
    record.payload.imageSha256 = meta.sha256;
    record.payload.maskCount = meta.maskCount;
    record.payload.privacyCheck = 'technician_confirmed';
    record.privacyStats = {
      bytesKeptOnDevice: meta.sourceBytes, bytesSent: jpeg.length, masksApplied: meta.maskCount,
      findingsByKind: record.id === 'C-2284' ? { face: 1, phone_number: 1 } : {},
    };
    const event = seed.auditEvents?.find(e => e.action === 'payload.approved' && e.target.id === record.id);
    if (event) event.summary = `Masked export approved (${jpeg.length} bytes). ${meta.maskCount} masks applied.`;
  }
}
