/** Attributes whose string value is read by people or assistive technology. */
const TEXT_ATTRIBUTES = /\b(?:label|title|aria-label|placeholder|alt|brand|caption|empty|hint|detail|text)="([^"]*)"/g;
const LETTERS = /\p{L}{2,}/u;

/** Removes `{...}` expressions, honouring nesting, so only literal markup is left. */
function stripExpressions(markup: string): string {
  let out = '';
  let depth = 0;
  for (const char of markup) {
    if (char === '{') depth++;
    else if (char === '}' && depth > 0) depth--;
    else if (depth === 0) out += char;
  }
  return out;
}

/**
 * Counts literal interface text in a Svelte component: text nodes and text attributes in the
 * markup. Script strings are not scanned; text passed through a prop is checked where it is written.
 */
export function hardcodedText(source: string): string[] {
  const markup = stripExpressions(source
    .replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/<style[\s\S]*?<\/style>/g, '')
    .replace(/<!--[\s\S]*?-->/g, ''));
  const found: string[] = [];
  for (const [, value] of markup.matchAll(TEXT_ATTRIBUTES)) if (LETTERS.test(value)) found.push(value.trim());
  const text = markup.replace(/<[^>]*>/g, '\n');
  for (const line of text.split('\n')) if (LETTERS.test(line)) found.push(line.trim());
  return found;
}
