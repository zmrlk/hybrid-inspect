import { foldCase } from '../domain/text';

// Only STOP phrases use visual equivalence. The same letters in IDs or citations stay distinct.
const lookalikes: Readonly<Record<string, string>> = {
  Α: 'a', α: 'a', А: 'a', а: 'a',
  Β: 'b', В: 'b', в: 'b',
  С: 'c', с: 'c',
  Ԁ: 'd', ԁ: 'd',
  Ε: 'e', Е: 'e', е: 'e',
  Η: 'h', Н: 'h', Һ: 'h', һ: 'h',
  Ι: 'i', ι: 'i', І: 'i', і: 'i', ı: 'i',
  Ј: 'j', ј: 'j',
  Κ: 'k', κ: 'k', К: 'k', к: 'k',
  Ӏ: 'l', ӏ: 'l',
  Μ: 'm', М: 'm', м: 'm',
  Ν: 'n',
  Ο: 'o', ο: 'o', О: 'o', о: 'o',
  Ρ: 'p', ρ: 'p', Р: 'p', р: 'p',
  Ѕ: 's', ѕ: 's',
  Τ: 't', Т: 't', т: 't',
  υ: 'u', ν: 'v',
  Χ: 'x', χ: 'x', Х: 'x', х: 'x',
  Υ: 'y', У: 'y', у: 'y',
  Ζ: 'z',
};

// A pictograph, selector or keycap can interrupt a word or separate words in a hazard phrase.
const decoration = '\uFE0F';

/** Canonical symptom text, retaining possible symbol boundaries and keeping adjacent numbers separate. */
export function stopWords(value: string): string {
  const letters = value.normalize('NFKC').normalize('NFD')
    .replace(/\p{M}+/gu, marks => /[\p{Variation_Selector}\u20E3]/u.test(marks) ? decoration : '')
    .replace(/\p{Extended_Pictographic}/gu, decoration)
    .replace(/[^\x00-\x7f]/gu, letter => lookalikes[letter] ?? letter);
  return foldCase(letters).match(/[\p{L}\uFE0F]+|\p{N}+/gu)?.join(' ') ?? '';
}

/** Match whole words up to the final prefix, including words next to or containing a decoration. */
export function containsStopPhrase(text: string, keyword: string): boolean {
  const prefix = stopWords(keyword).replaceAll(decoration, '').trim();
  if (!prefix) return false;
  if (!text.includes(decoration)) return (' ' + text).includes(' ' + prefix);
  // After normalization each word contains only letters or numbers, so each literal is safe in a pattern.
  const boundary = '[ ' + decoration + ']';
  const phrase = prefix.split(/ +/u).map(word => [...word].join(decoration + '*')).join(boundary + '+');
  return new RegExp('(?:^|' + boundary + ')' + phrase, 'u').test(text);
}
