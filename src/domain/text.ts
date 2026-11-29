/** Comparison keys never replace the spelling stored in a document or catalogue. */
export function normalizeText(value: string, mode: 'text' | 'identifier' = 'text'): string {
  const canonical = value.normalize('NFC').replace(/[‘’‚]/g, "'").replace(/[“”„]/g, '"')
    .replace(/[‐‑–—]/g, '-').replace(/[\s\u200B]+/gu, ' ').trim();
  return mode === 'identifier' ? canonical : canonical.toLowerCase().normalize('NFC');
}

export function sameIdentifier(left: string, right: string): boolean {
  const key = normalizeText(left, 'identifier');
  return key.length > 0 && key === normalizeText(right, 'identifier');
}

/** Multiple rows may refer to one identifier, but two distinct source spellings cannot resolve a lookup. */
export function uniqueIdentifier(value: string, candidates: Iterable<string>, mode: 'text' | 'identifier' = 'identifier'): string | null {
  const key = normalizeText(value, mode);
  if (!key) return null;
  let found: string | null = null;
  for (const candidate of candidates) {
    if (normalizeText(candidate, mode) !== key) continue;
    if (found !== null && candidate !== found) return null;
    found = candidate;
  }
  return found;
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** Map normalized word boundaries to UTF-16 offsets in the original page, including collapsed whitespace. */
function sourceOffsets(page: string): Map<number, number> {
  const offsets = new Map<number, number>();
  let position = 0;
  for (const word of page.matchAll(/[^\s\u200B]+/gu)) {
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
