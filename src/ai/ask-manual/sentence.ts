import { hasForbiddenText, normalizeText } from '../../domain/text';

const sentences = new Intl.Segmenter('en', { granularity: 'sentence' });

/** The bundled text exports have two header lines, page-numbered clauses and a footer.
 * Unstructured pages retain all words and numbers, including a quantity at the start of a sentence.
 */
function paragraphs(page: string): string[] {
  const layout = /^[^\n]+\(fictional\)\r?\n[^\n]+\r?\n([\s\S]*?)\r?\nPage (\d+) of \d+\s*$/u.exec(page);
  if (!layout) return [page];
  return layout[1].split(new RegExp('(?:^|\\r?\\n)' + layout[2] + '\\.\\d+[ \\t]+', 'u'));
}

/** A PDF line wrap is not a sentence boundary. Return only an unambiguous complete source sentence. */
export function quotedSentence(page: string, quote: string): string | null {
  if (hasForbiddenText(page) || hasForbiddenText(quote)) return null;
  const expected = normalizeText(quote);
  const matches = new Set<string>();
  for (const source of paragraphs(page)) {
    // Keep the original offsets so a verified sentence retains the manual's spelling and spacing.
    for (const { segment, index } of sentences.segment(source.replace(/[\r\n\u2028\u2029]/gu, ' '))) {
      const original = source.slice(index, index + segment.length).trim();
      if (/[.!?]["'”’»)]*$/u.test(original) && normalizeText(original) === expected) matches.add(original);
    }
  }
  return matches.size === 1 ? [...matches][0] : null;
}
