export type ReplyLine =
  | { kind: 'stop' }
  | { kind: 'citation'; title: string; page: number; quote: string }
  | { kind: 'text'; text: string };

const SEPARATOR = ' · p. ';
const CITATION = /^(.+) · p\. (\d+) — (.+)$/;

/** One manual reference in a catalogue reply; {@link replyLines} reads it back. */
export function citationLine(title: string, page: number, quote: string) {
  return title + SEPARATOR + page + ' — ' + quote;
}

/** Splits a stored reply into the STOP marker, manual citations and plain lines; free text stays plain. */
export function replyLines(text: string): ReplyLine[] {
  return text.split('\n').map(line => line.trim()).filter(Boolean).map((line): ReplyLine => {
    if (line === 'STOP') return { kind: 'stop' };
    const cite = CITATION.exec(line);
    return cite ? { kind: 'citation', title: cite[1], page: Number(cite[2]), quote: cite[3] } : { kind: 'text', text: line };
  });
}
