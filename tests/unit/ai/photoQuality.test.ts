import { describe, expect, it } from 'vitest';
import cases from '../../../public/demo/cases.json';
import { measureGray, measuredPhotoCheck, toGray, worstPhotoCheck } from '../../../src/lib/ai/photoQuality';
import type { PhotoCheck } from '../../../src/lib/contracts';
import { readPng } from './helpers/png';

const demo = cases as { id: string; expected: { photoCheck: PhotoCheck } }[];

function measured(id: string): PhotoCheck {
  const { rgba, width, height } = readPng(`public/demo/images/${id}.png`);
  return measuredPhotoCheck(measureGray(toGray(rgba, width, height)));
}

describe('measuredPhotoCheck on the demo images', () => {
  // Presence of equipment is the model's job, so an empty stand must still measure OK here.
  const expectedFromPixels = (c: (typeof demo)[number]) => (c.expected.photoCheck === 'SUBJECT_NOT_VISIBLE' ? 'OK' : c.expected.photoCheck);

  it.each(demo.map((c) => [c.id, expectedFromPixels(c)]))('%s measures %s', (id, expected) => {
    expect(measured(id)).toBe(expected);
  });
});

describe('worstPhotoCheck', () => {
  it('picks the most severe rating', () => {
    expect(worstPhotoCheck('OK', 'NAMEPLATE_UNREADABLE', 'OK')).toBe('NAMEPLATE_UNREADABLE');
    expect(worstPhotoCheck('BLURRY', 'SUBJECT_NOT_VISIBLE')).toBe('SUBJECT_NOT_VISIBLE');
    expect(worstPhotoCheck('OK', 'OK')).toBe('OK');
  });
});

describe('toGray', () => {
  it('averages blocks and keeps the longer side within the limit', () => {
    const rgba = new Uint8Array(4 * 4 * 4).fill(255);
    const g = toGray(rgba, 4, 4, 2);
    expect([g.width, g.height]).toEqual([2, 2]);
    expect(Math.round(g.data[0])).toBe(255);
  });
});
