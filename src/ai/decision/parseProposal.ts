import { hasForbiddenText } from '../../domain/text';

/** Invalid JSON or a disallowed character anywhere in the response consumes a correction attempt. */
export function parseProposal(text: string): unknown {
  if (hasForbiddenText(text)) return null;
  try {
    const proposal: unknown = JSON.parse(text);
    // JSON.parse keeps the last duplicate member. Check escaped strings even in discarded members.
    if (text.includes('\\')) {
      for (const [literal] of text.matchAll(/"(?:[^"\\]|\\.)*"/gu)) {
        if (literal.includes('\\') && hasForbiddenText(JSON.parse(literal))) return null;
      }
    }
    return proposal;
  } catch {
    return null;
  }
}
