/**
 * Splits text so that every word containing a digit (serial numbers, codes, times, amounts)
 * can be rendered unbreakable: when space runs out the whole word moves to the next line
 * instead of breaking at a hyphen.
 */
export function unbreakableParts(text: string): { text: string; keep: boolean }[] {
  return text.split(/(\S*\d\S*)/).filter(Boolean).map((part) => ({ text: part, keep: /\d/.test(part) && !/\s/.test(part) }));
}
