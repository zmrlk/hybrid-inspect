/**
 * Turns an RB-HP-1 export into readings that point back to their source line. Drag-and-drop and
 * the file picker end in the same {@link importExportText}, which a serial transport can call too,
 * so every way in validates with the one reader in `src/domain/device-profile`.
 *
 * Nothing here leaves the browser: the raw text, including `config` and `note` site data, stays in
 * the returned object for the laptop to show and sanitize.
 */
import { DeviceExportError, readExport, type DeviceExport, type ExportEntry } from '../../domain/device-profile';

/** Exports are a few kilobytes; anything far larger is not an RB-HP-1 export. */
export const MAX_EXPORT_BYTES = 256 * 1024;

export type ImportSource = { kind: 'file'; name: string } | { kind: 'serial'; port: string };

export interface SourcedReading {
  key: string;
  value: string;
  /** 1-based line in {@link ImportedExport.lines}. */
  line: number;
}

export interface ImportedExport {
  source: ImportSource;
  identify: DeviceExport['identify'];
  readings: SourcedReading[];
  /** `config` and `note` entries: site and personal data, kept only for local sanitizing. */
  siteData: ExportEntry[];
  /** Raw export split into lines; `lines[n - 1]` is line `n`. */
  lines: string[];
}

export type ImportResult =
  | { ok: true; value: ImportedExport }
  /** `line` is null when the problem is the file itself rather than one of its lines. */
  | { ok: false; line: number | null; message: string };

const fail = (message: string, line: number | null = null): ImportResult => ({ ok: false, line, message });

/** Validates export text from any transport. */
export function importExportText(text: string, source: ImportSource): ImportResult {
  if (text.trim() === '') return fail('The file is empty.');
  let parsed: DeviceExport;
  try {
    parsed = readExport(text);
  } catch (e) {
    if (e instanceof DeviceExportError) {
      return e.line === 1 && !text.startsWith('RB-HP-1 EXPORT')
        ? fail('This is not an RB-HP-1 export.', 1)
        : fail(`Line ${e.line}: ${e.message.replace(/^line \d+: /, '')}.`, e.line);
    }
    throw e;
  }
  return {
    ok: true,
    value: {
      source,
      identify: parsed.identify,
      readings: parsed.entries.filter((e) => e.section === 'read').map(({ key, value, line }) => ({ key, value, line })),
      siteData: parsed.entries.filter((e) => e.section === 'config' || e.section === 'note'),
      lines: text.split(/\r?\n/),
    },
  };
}

export async function importExportFile(file: File): Promise<ImportResult> {
  if (file.size === 0) return fail('The file is empty.');
  if (file.size > MAX_EXPORT_BYTES) return fail('This file is too large to be an RB-HP-1 export.');
  return importExportText(await file.text(), { kind: 'file', name: file.name });
}

function single(files: FileList | null | undefined): File | ImportResult {
  if (!files || files.length === 0) return fail('No file was selected.');
  if (files.length > 1) return fail('Choose one export file at a time.');
  return files[0];
}

/** Handles a `drop` event; the caller still calls `preventDefault` on `dragover`. */
export async function importFromDrop(event: DragEvent): Promise<ImportResult> {
  event.preventDefault();
  const f = single(event.dataTransfer?.files);
  return f instanceof File ? importExportFile(f) : f;
}

/** Handles `change` on `<input type="file">` and clears it so the same file can be chosen again. */
export async function importFromPicker(input: HTMLInputElement): Promise<ImportResult> {
  const f = single(input.files);
  input.value = '';
  return f instanceof File ? importExportFile(f) : f;
}

/** Fragment id of a source line, for a "show source" link into a rendered export. */
export const lineAnchor = (line: number): string => `rb-line-${line}`;
