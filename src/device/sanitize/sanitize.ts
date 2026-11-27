/**
 * Cleans an imported RB-HP-1 export on the laptop before anything from it may be shared.
 *
 * Rules run first and never need a model: every `config` value is dropped (Wi-Fi SSID and
 * password, coordinates, any other site setting), and coordinates, e-mail addresses, entry codes
 * and phone numbers are cut from `note` and comment lines. Only then does Gemini Nano, through the
 * ONLY_ON_DEVICE guard, pick the technical fragments of each note. A fragment survives only if it
 * occurs verbatim in the note and names no one, so the model can drop text but never add any.
 * Without the local model a note is withheld, never sent to the cloud. `read` and `identify` lines (fault codes, counters, settings) are kept verbatim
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

export type RemovalReason = 'wifi_ssid' | 'wifi_password' | 'coordinates' | 'site_config' | 'phone' | 'email' | 'access_code' | 'note_fragment' | 'note_personal' | 'note_withheld';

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
  /** UTF-8 size of the rule-cleaned note given to the local model and of its raw answer. */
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

/** Picks technical fragments of one note on the device; throws when on-device inference cannot be guaranteed. */
export type NoteExtractor = (note: string) => Promise<{ fragments: string[]; ms: number; bytesOut: number }>;

const COORDINATES = /-?\d{1,3}\.\d{3,}\s*[,;]\s*-?\d{1,3}\.\d{3,}/g;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/g;
// Entry codes and passwords up to the end of the clause, so a code with spaces goes whole;
// a bare "code" is left alone so fault codes such as "code E-HP" stay.
const ACCESS = /\b(?:(?:gate|door|alarm|access|entry|lock|garage|key ?box|wi-?fi)\s+(?:code|pin|password|passcode)|pin|passcode|password)\b[^,;\n]*?(?=[,;\n]|\.(?:\s|$)|$)/gi;
// Seven or more digits with optional separators: phone numbers, not short codes such as E-HP or 70.
const PHONE = /\+?\d(?:[\s().-]?\d){6,}/g;
// Capitalised word runs (names, streets): a fragment containing one is dropped.
const NAME_RUN = /(?<![\p{L}\p{N}])\p{Lu}\p{Ll}+(?:\s+\p{Lu}\p{Ll}+)+/u;

const CONFIG_REASONS: [RegExp, RemovalReason][] = [
  [/(^|\.)(password|pass|psk|passphrase|key)$/, 'wifi_password'],
  [/(^|\.)ssid$/, 'wifi_ssid'],
  [/(^|\.)(gps|lat|lon|lng|location|coordinates)$/, 'coordinates'],
];

function cleanText(text: string, line: number, removals: Removal[]): string {
  let out = text;
  for (const [re, reason] of [[COORDINATES, 'coordinates'], [EMAIL, 'email'], [ACCESS, 'access_code'], [PHONE, 'phone']] as const) {
    out = out.replace(re, () => {
      removals.push({ line, reason });
      return REMOVED;
    });
  }
  return out;
}

const NOTE_SCHEMA = {
  type: 'object',
  properties: { technical: { type: 'array', maxItems: 8, items: { type: 'string', maxLength: 200 } } },
  required: ['technical'],
} as const;

export const NOTE_PROMPT = [
  'From this installer note in a heat pump service log, copy the parts that state technical facts',
  'about the device: faults, symptoms, readings, work done. Copy each part word for word.',
  'Leave out names, addresses, phone numbers, visit times, access codes, keys and requests.',
  'If no part is technical, return an empty list. Reply as JSON {"technical": ["..."]}.',
  'Note:',
].join('\n');

/** Default extractor: Gemini Nano through Firebase AI Logic in ONLY_ON_DEVICE mode. */
export const extractNoteOnDevice: NoteExtractor = async (note) => {
  const model: GenerativeModel = onDeviceModel(NOTE_SCHEMA);
  const { text, ms } = await generateOnDevice(model, [{ type: 'text', text: `${NOTE_PROMPT}\n${note}` }]);
  const value = (JSON.parse(text) as { technical?: unknown }).technical;
  if (!Array.isArray(value) || !value.every((f) => typeof f === 'string')) throw new Error('On-device answer has no fragment list.');
  return { fragments: value, ms, bytesOut: bytes(text) };
};

const bytes = (s: string) => new TextEncoder().encode(s).length;

export async function sanitizeExport(x: ImportedExport, extract: NoteExtractor = extractNoteOnDevice): Promise<SanitizedExport> {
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
      const out = await extract(ruled);
      // Keep the note's own text for each fragment, so the model's casing cannot hide a name.
      const lower = ruled.toLowerCase();
      const kept = out.fragments
        .map((f) => f.trim().replace(/[.;,]+$/, ''))
        .map((f) => {
          const at = f === '' ? -1 : lower.indexOf(f.toLowerCase());
          return at < 0 ? '' : ruled.slice(at, at + f.length);
        })
        .filter((f) => f !== '' && !f.includes(REMOVED) && !NAME_RUN.test(f));
      if (kept.length === 0) removals.push({ line: e.line, reason: 'note_personal' });
      else if (kept.length < out.fragments.length) removals.push({ line: e.line, reason: 'note_fragment' });
      value = kept.length ? `${kept.join('; ')}.` : REMOVED;
      Object.assign(run, { origin: 'on_device', ms: out.ms, bytesOut: out.bytesOut });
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
