/** Source spelling is retained separately from the natural-language comparison key. */
export function normalizeText(value: string): string {
  return value.normalize('NFC').replace(/[\p{Cf}\p{Z}\s]+/gu, ' ').trim()
    .replace(/\p{Pd}/gu, '-').replace(/[\p{Pi}\p{Pf}'"‚„]/gu, "'").toLowerCase().normalize('NFC');
}

export function isBlank(value: string): boolean {
  return !normalizeText(value);
}

export function validIdentifier(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && !/[^A-Za-z0-9._-]/u.test(value);
}

export function sameManufacturer(left: string, right: string): boolean {
  return typeof left === 'string' && left === right && left.split(' ').every(validIdentifier);
}

export function sameIdentifier(left: string, right: string): boolean {
  return left === right && validIdentifier(left);
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export function graphemeCount(value: string): number {
  return Array.from(graphemes.segment(value)).length;
}

/** Map normalized word boundaries to UTF-16 offsets in the original page, including collapsed whitespace. */
function sourceOffsets(page: string): Map<number, number> {
  const offsets = new Map<number, number>();
  let position = 0;
  for (const word of page.matchAll(/[^\s\p{Cf}\p{Z}]+/gu)) {
    if (position) position++;
    offsets.set(position, word.index);
    if (/^[\x21-\x7e]+$/.test(word[0])) {
      for (let i = 1; i <= word[0].length; i++) offsets.set(position + i, word.index + i);
      position += word[0].length;
    } else {
      for (const { segment, index } of graphemes.segment(word[0])) {
        position += normalizeText(segment).length;
        offsets.set(position, word.index + index + segment.length);
      }
    }
  }
  return offsets;
}

/** Repeated identical spans on one page have the same citation. Different original spellings are ambiguous. */
export function pageSpans(page: string, proposed: string): string[] {
  const key = normalizeText(proposed);
  if (!key) return [];
  const normalized = normalizeText(page);
  let at = normalized.indexOf(key);
  if (at < 0) return [];
  const direct = page.length === normalized.length && /^[\x00-\x7f]*$/.test(page);
  const offsets = direct ? null : sourceOffsets(page);
  const spans = new Set<string>();
  while (at >= 0) {
    const start = offsets ? offsets.get(at) : at;
    const end = offsets ? offsets.get(at + key.length) : at + key.length;
    if (start !== undefined && end !== undefined) {
      const span = page.slice(start, end);
      if (normalizeText(span) === key) spans.add(span);
    }
    if (spans.size > 1) break;
    at = normalized.indexOf(key, at + 1);
  }
  return [...spans];
}
