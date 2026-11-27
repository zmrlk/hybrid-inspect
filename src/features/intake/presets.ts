import type { PhotoCheck, PrivacyState } from '../../lib/contracts';
import { FIXTURE_TAGS } from '../../lib/gateway/fixture';

/** One entry of `public/demo/cases.json`; only the fields the UI reads. */
export interface DemoCase {
  id: string;
  file: string;
  note: string;
  expected: { photoCheck: PhotoCheck; privacy: PrivacyState };
}

/** Resolves to an empty list when the demo set is not deployed, so the presets simply hide. */
export async function loadDemoCases(url = '/demo/cases.json'): Promise<DemoCase[]> {
  try {
    const res = await fetch(url);
    if (!res.ok) return [];
    const data: unknown = await res.json();
    return Array.isArray(data) ? (data as DemoCase[]) : [];
  } catch {
    return [];
  }
}

/**
 * The fixture gateway ignores pixels and picks its answer from tags in the note, so a demo
 * photo gets the tag that matches its expected outcome; the real gateway gets the plain note.
 */
export function noteForGateway(demo: DemoCase, fixture: boolean, masked = false): string {
  if (!fixture) return demo.note;
  if (demo.expected.privacy === 'PERSONAL_DATA' && !masked) return `${demo.note} ${FIXTURE_TAGS.badge}`;
  if (demo.expected.photoCheck !== 'OK') return `${demo.note} ${FIXTURE_TAGS.blurry}`;
  return demo.note;
}
