/** Keep short numeric tokens together while leaving prose and oversized identifiers free to wrap. */
export function unbreakableParts(text: string): { text: string; keep: boolean }[] {
  const parts = [];
  let start = 0;
  for (const match of text.matchAll(/[^\s“”"«»]+/gu)) {
    const word = match[0];
    if (!/\p{Nd}/u.test(word) || [...word].length > 24) continue;

    if (start < match.index) parts.push({ text: text.slice(start, match.index), keep: false });
    parts.push({ text: word, keep: true });
    start = match.index + word.length;
  }
  if (start < text.length) parts.push({ text: text.slice(start), keep: false });
  return parts;
}
