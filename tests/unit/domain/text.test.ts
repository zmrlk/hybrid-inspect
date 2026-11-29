import { describe, expect, it } from 'vitest';
import { foldCase, pageSpans } from '../../../src/domain/text';

describe('Unicode comparison of printed evidence', () => {
  it.each([['Straße ẞ', 'strasse ss'], ['ΟΣ ς', 'οσ σ'], ['İIı', 'i\u0307iı'], ['ꭰᎠ', 'ᎠᎠ']])(
    'uses the default case fold of %s', (source, folded) => {
      expect(foldCase(source)).toBe(folded);
    });

  it('returns complete source graphemes after an expansion', () => {
    expect(pageSpans('Maße: Straße seals.', 'STRASSE')).toEqual(['Straße']);
    expect(pageSpans('ß', 's')).toEqual([]);
  });

  it('keeps accents, compatibility forms and visual lookalikes distinct in a citation', () => {
    for (const printed of ['séals', 'ｓｅａｌｓ', 'ѕeals']) {
      expect(pageSpans(printed, 'seals')).toEqual([]);
    }
  });
});
