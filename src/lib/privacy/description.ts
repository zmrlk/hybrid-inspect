export const HIDDEN = '[hidden]';

const PATTERNS = [
  /[^\s@]+@[^\s@]+/g, // email
  /\+?\d[\d\s().\-/]*\d|\d/g, // phone numbers, house numbers, IDs
  /\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+)+\b/g, // capitalised word runs such as names and street names
];

/**
 * Hides values the model copied from the photo or note into a finding description.
 * Over-hiding is acceptable: the description only has to say what kind of item was found.
 */
export function redactDescription(description: string): string {
  let out = description;
  for (const p of PATTERNS) out = out.replace(p, HIDDEN);
  return out.replace(/\[hidden\](?:\s*\[hidden\])+/g, HIDDEN);
}
