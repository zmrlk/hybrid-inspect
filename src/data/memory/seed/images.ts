import type { CaseImage, SharedCase } from '../../../domain';
import type { DemoSeed } from '../../repository';
import manifest from './images/manifest.json';

const exportsByPath = import.meta.glob<string>('./images/*.jpg', { eager: true, query: '?inline', import: 'default' });

function readApprovedJpeg(id: string): Uint8Array {
  const url = exportsByPath['./images/' + id + '.jpg'];
  const prefix = 'data:image/jpeg;base64,';
  if (!url?.startsWith(prefix)) throw new Error('Missing approved image for ' + id);
  return Uint8Array.from(atob(url.slice(prefix.length)), char => char.charCodeAt(0));
}

/** Resolve only the bundled export named by this case's approval, including after a seed is cloned. */
export function walkthroughImage(record: SharedCase): CaseImage | undefined {
  const meta = manifest[record.id as keyof typeof manifest];
  if (!record.payload.imageStored || !meta || record.payload.imageSha256 !== meta.sha256) return;
  return { jpeg: readApprovedJpeg(record.id), width: meta.width, height: meta.height, sha256: meta.sha256 };
}

export function attachWalkthroughImages(seed: DemoSeed): void {
  for (const record of seed.cases ?? []) {
    const meta = manifest[record.id as keyof typeof manifest];
    if (!meta) throw new Error('Missing image manifest entry for ' + record.id);
    const jpeg = readApprovedJpeg(record.id);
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
