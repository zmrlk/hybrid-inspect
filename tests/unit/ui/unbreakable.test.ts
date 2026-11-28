import { describe, expect, it } from 'vitest';
import { unbreakableParts } from '../../../src/ui/unbreakable';

describe('unbreakableParts', () => {
  it('keeps serial numbers and times whole and leaves words free to wrap', () => {
    expect(unbreakableParts('Fixed on first visit · HX1200-26-0624')).toEqual([
      { text: 'Fixed on first visit · ', keep: false },
      { text: 'HX1200-26-0624', keep: true },
    ]);
    expect(unbreakableParts('12:00 · Pressure drops').filter((p) => p.keep).map((p) => p.text)).toEqual(['12:00']);
  });

  it('returns plain text untouched', () => {
    expect(unbreakableParts('Routine inspection')).toEqual([{ text: 'Routine inspection', keep: false }]);
  });
});
