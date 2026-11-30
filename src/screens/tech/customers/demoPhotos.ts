/**
 * Bundled photos of the fictional demo devices, so a reviewer without a camera or a local model can
 * walk the path. Values read from these files are fixtures and carry the `demo_fixture` badge.
 */

const SOURCES = ['/demo/washer/cases.json', '/demo/heat-pump/cases.json'];

export interface DemoPhoto {
  id: string;
  file: string;
  packId: string;
  note: string;
  symptom: string;
  /** Equipment line as printed in the fixture, e.g. "Velqorvex WV-7 washing machine". */
  equipment: string;
  serialNumber: string | null;
  photoCheck: string;
}

interface DemoCase {
  id: string; file?: string; packId?: string; note: string;
  expected?: { photoCheck?: string };
  expectedCard?: { equipment?: string | null; serialNumber?: string | null; symptom?: string | null };
}

let cached: Promise<DemoPhoto[]> | null = null;

export function demoPhotos(): Promise<DemoPhoto[]> {
  cached ??= Promise.all(SOURCES.map(async (url) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(url);
    return (await response.json()) as DemoCase[];
  })).then((lists) => lists.flat().flatMap((row) => row.file && row.packId ? [{
    id: row.id, file: row.file, packId: row.packId, note: row.note,
    symptom: row.expectedCard?.symptom ?? row.note,
    equipment: row.expectedCard?.equipment ?? '',
    serialNumber: row.expectedCard?.serialNumber ?? null,
    photoCheck: row.expected?.photoCheck ?? 'OK',
  }] : []));
  cached.catch(() => { cached = null; });
  return cached;
}

/** Sharp demo photos of one pack: a blurred one would only show the retake path. */
export async function demoPhotosFor(packId: string | null | undefined): Promise<DemoPhoto[]> {
  return (await demoPhotos()).filter((photo) => photo.packId === packId && photo.photoCheck === 'OK');
}

export async function demoFile(photo: Pick<DemoPhoto, 'file' | 'id'>): Promise<File> {
  const response = await fetch(photo.file);
  if (!response.ok) throw new Error(photo.file);
  const blob = await response.blob();
  return new File([blob], photo.id + '.png', { type: blob.type || 'image/png' });
}
