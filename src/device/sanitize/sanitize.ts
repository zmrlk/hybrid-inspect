/**
 * Cleans an imported RB-HP-1 export on the laptop before anything from it may be shared.
 *
 * Rules run first and never need a model: every `config` value is dropped (Wi-Fi SSID and
 * password, coordinates, any other site setting), and coordinates, phone numbers and e-mail
 * addresses are cut from `note` and comment lines. Only then is each note rewritten by Gemini
 * Nano through the ONLY_ON_DEVICE guard. Without the local model a note is withheld, never sent
 * to the cloud. `read` and `identify` lines (fault codes, counters, settings) are kept verbatim
 * and every line keeps its number, so a diagnostic card can still link to its source line.
 *
 * The input is not modified: the raw export stays with the caller on the laptop.
 */
import type { GenerativeModel } from 'firebase/ai';
import { generateOnDevice, onDeviceModel } from '../../lib/ai/onDevice';
import type { AiOrigin } from '../../lib/contracts';
import type { ImportedExport, SourcedReading } from '../import';

export const REMOVED = '[removed]';
export const WITHHELD = '[withheld: on-device model unavailable]';

export type RemovalReason = 'wifi_ssid' | 'wifi_password' | 'coordinates' | 'site_config' | 'phone' | 'email' | 'name' | 'note_withheld';

export interface Removal {
  /** 1-based line in the export. */
  line: number;
  reason: RemovalReason;
}

export interface NoteRun {
  line: number;
  /** `on_device` only when the SDK reported on-device inference; `null` when the note was withheld. */
  origin: Extract<AiOrigin, 'on_device'> | null;
  ms: number;
  /** UTF-8 size of the rule-cleaned note given to the local model and of its answer. */
  bytesIn: number;
  bytesOut: number;
  error: string | null;
}

export interface SanitizedExport {
  identify: ImportedExport['identify'];
  readings: SourcedReading[];
  /** Same length and numbering as the imported lines; only site data and comments differ. */
  lines: string[];
  removals: Removal[];
  notes: NoteRun[];
}

/** Rewrites one note on the device; throws when on-device inference cannot be guaranteed. */
export type NoteRewriter = (note: string) => Promise<{ text: string; ms: number }>;

const COORDINATES = /-?\d{1,3}\.\d{3,}\s*[,;]\s*-?\d{1,3}\.\d{3,}/g;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/g;
// Seven or more digits with optional separators: phone numbers, not short codes such as E-HP or 70.
const PHONE = /\+?\d(?:[\s().-]?\d){6,}/g;
// Capitalised word runs (names, streets) the model may still repeat in its answer.
const NAME_RUN = /\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+)+\b/g;

const CONFIG_REASONS: [RegExp, RemovalReason][] = [
  [/(^|\.)(password|pass|psk|passphrase|key)$/, 'wifi_password'],
  [/(^|\.)ssid$/, 'wifi_ssid'],
  [/(^|\.)(gps|lat|lon|lng|location|coordinates)$/, 'coordinates'],
];

function cleanText(text: string, line: number, removals: Removal[]): string {
  let out = text;
  for (const [re, reason] of [[COORDINATES, 'coordinates'], [EMAIL, 'email'], [PHONE, 'phone']] as const) {
    out = out.replace(re, () => {
      removals.push({ line, reason });
      return REMOVED;
    });
  }
  return out;
}

const NOTE_SCHEMA = {
  type: 'object',
  properties: { note: { type: 'string', maxLength: 400 } },
  required: ['note'],
} as const;

export const NOTE_PROMPT = [
  'Rewrite this installer note from a heat pump service log for a service network.',
  'Keep only technical facts about the device, its faults and the work done.',
  'Remove names, addresses, phone numbers, visit times, how to get in and where keys are.',
  'If nothing technical is left, return an empty note. Reply as JSON {"note": "..."}.',
  'Note:',
].join('\n');

/** Default rewriter: Gemini Nano through Firebase AI Logic in ONLY_ON_DEVICE mode. */
export const rewriteNoteOnDevice: NoteRewriter = async (note) => {
  const model: GenerativeModel = onDeviceModel(NOTE_SCHEMA);
  const { text, ms } = await generateOnDevice(model, [{ type: 'text', text: `${NOTE_PROMPT}\n${note}` }]);
  const value = (JSON.parse(text) as { note?: unknown }).note;
  if (typeof value !== 'string') throw new Error('On-device answer has no note.');
  return { text: value, ms };
};

const bytes = (s: string) => new TextEncoder().encode(s).length;

export async function sanitizeExport(x: ImportedExport, rewrite: NoteRewriter = rewriteNoteOnDevice): Promise<SanitizedExport> {
  const lines = [...x.lines];
  const removals: Removal[] = [];
  const notes: NoteRun[] = [];

  for (const e of x.siteData) {
    const i = e.line - 1;
    if (e.section === 'config') {
      const reason = CONFIG_REASONS.find(([re]) => re.test(e.key))?.[1] ?? 'site_config';
      removals.push({ line: e.line, reason });
      lines[i] = `config.${e.key}=${REMOVED}`;
      continue;
    }
    const ruled = cleanText(e.value, e.line, removals);
    const run: NoteRun = { line: e.line, origin: null, ms: 0, bytesIn: bytes(ruled), bytesOut: 0, error: null };
    let value: string;
    try {
      const out = await rewrite(ruled);
      // The model's answer goes through the rules again: it may copy a number or a name back.
      value = cleanText(out.text, e.line, removals).replace(NAME_RUN, () => {
        removals.push({ line: e.line, reason: 'name' });
        return REMOVED;
      });
      Object.assign(run, { origin: 'on_device', ms: out.ms, bytesOut: bytes(out.text) });
    } catch (err) {
      value = WITHHELD;
      removals.push({ line: e.line, reason: 'note_withheld' });
      run.error = err instanceof Error ? err.message : String(err);
    }
    notes.push(run);
    lines[i] = `note.${e.key}=${value}`;
  }

  lines.forEach((l, i) => {
    if (l.startsWith('#')) lines[i] = cleanText(l, i + 1, removals);
  });

  return { identify: x.identify, readings: x.readings, lines, removals, notes };
}
