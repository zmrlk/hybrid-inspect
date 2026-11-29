import { ID_PATTERN } from './spec';

const identifier = new RegExp(ID_PATTERN);
const forbiddenText = /(?![\t\n\r])[\p{Cc}\p{Cf}]/u;

export function hasForbiddenText(value: unknown): boolean {
  const pending: unknown[] = [value];
  const seen = new Set<object>();
  while (pending.length) {
    const item = pending.pop();
    if (typeof item === 'string' && forbiddenText.test(item)) return true;
    if (item && typeof item === 'object' && !seen.has(item)) {
      seen.add(item);
      for (const [key, field] of Object.entries(item)) {
        if (forbiddenText.test(key)) return true;
        pending.push(field);
      }
    }
  }
  return false;
}

/** Unicode default full case folding, independent of the user's locale. */
export function foldCase(value: string): string {
  if (/^[\x00-\x7f]*$/.test(value)) return value.toLowerCase();
  // Uppercase expansion followed by per-letter lowercase agrees with the Unicode C/F
  // mappings except for dotless i, capital sharp S and Cherokee (which folds to uppercase).
  return Array.from(value, letter => {
    if (letter === 'ı') return letter;
    if (letter === 'ẞ') return 'ss';
    if (/\p{Script=Cherokee}/u.test(letter)) return letter.toUpperCase();
    return letter.toUpperCase().toLowerCase();
  }).join('');
}

/** Comparison key for permitted natural language; source spelling stays on the citation. */
export function normalizeText(value: string): string {
  return foldCase(value.normalize('NFC')).normalize('NFC').replace(/[\p{Z}\t\n\r]+/gu, ' ').replace(/^ | $/g, '');
}

export function isBlank(value: string): boolean {
  return !normalizeText(value);
}

export function validIdentifier(value: unknown): value is string {
  return typeof value === 'string' && identifier.test(value);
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
  for (const word of page.matchAll(/[^\t\r\n\p{Z}]+/gu)) {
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
  if (forbiddenText.test(page) || forbiddenText.test(proposed)) return [];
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
