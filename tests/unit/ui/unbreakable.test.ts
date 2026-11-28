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

  it.each([[24, true], [25, false]] as const)('wraps a %i-character code according to its length', (length, keep) => {
    const code = 'HX' + '4'.repeat(length - 2);
    const text = `circulation “${code}” HX-450`;
    const parts = unbreakableParts(text);
    expect(parts.map(part => part.text).join('')).toBe(text);
    expect(parts.filter(part => part.keep).map(part => part.text)).toEqual(keep ? [code, 'HX-450'] : ['HX-450']);
  });
});
