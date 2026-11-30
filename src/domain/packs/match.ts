import type { DevicePack } from '../records';
import type { DeviceFamily } from '../vocab';

/** What the nameplate (or the technician) says about the device. */
export interface PackQuery {
  family?: DeviceFamily | null;
  /** Model as read from the nameplate; OCR spacing and dashes do not matter. */
  model: string | null;
  serialNumber: string | null;
  /** Technician's correction; replaces `model` when set. */
  manualModel?: string | null;
}

export type PackMatchReason = 'unknown_model' | 'missing_serial' | 'serial_mismatch' | 'ambiguous';

/**
 * `matched` is the only result a recommendation may start from. Every other result lists the
 * candidates still in play so the screen can ask for the missing data.
 */
export type PackMatch =
  | { status: 'matched'; pack: DevicePack; model: string; source: 'nameplate' | 'manual' }
  | { status: 'needs_input'; reason: PackMatchReason; candidates: DevicePack[] };

const normalize = (s: string): string => s.toUpperCase().replace(/[\s\-_./]/g, '');

/** The spelling used on the pack's verified manuals for this recognized model. */
export function canonicalModel(pack: DevicePack, model: string): string | undefined {
  const key = normalize(model);
  return pack.models.find(m => normalize(m) === key);
}

const tokens = (s: string): string[] => s.toUpperCase().match(/\p{L}+|\p{N}+/gu) ?? [];

const containsRun = (hay: string[], run: string[]): boolean =>
  run.length > 0 && hay.some((_, i) => run.every((t, j) => hay[i + j] === t));

/**
 * The pack model named in free text such as "Velqorvex WV-7" or "WV 7 washer". Letter and digit
 * runs must match whole, so HX-450 is not found in HX-4500; the longest model wins (HX-1200 Mk II).
 */
export function modelIn(pack: DevicePack, text: string): string | undefined {
  const exact = canonicalModel(pack, text);
  if (exact) return exact;
  const hay = tokens(text);
  return pack.models
    .filter(m => containsRun(hay, tokens(m)))
    .sort((a, b) => tokens(b).length - tokens(a).length)[0];
}

const newerVersion = (a: string, b: string): number => a.localeCompare(b, 'en', { numeric: true });

/** Keeps only the newest version of each pack id. */
export function latestPacks(packs: readonly DevicePack[]): DevicePack[] {
  const byId = new Map<string, DevicePack>();
  for (const p of packs) {
    const current = byId.get(p.id);
    if (!current || newerVersion(p.version, current.version) > 0) byId.set(p.id, p);
  }
  return [...byId.values()];
}

/** A pack without a pattern accepts any serial; a malformed pattern accepts none. */
function serialFits(pack: DevicePack, serial: string): boolean {
  if (pack.serialPattern === null) return true;
  try {
    return new RegExp(pack.serialPattern).test(serial);
  } catch {
    return false;
  }
}

/** Finds the one approved pack for a device, or says what is missing before a decision. */
export function matchPack(packs: readonly DevicePack[], query: PackQuery): PackMatch {
  const manual = query.manualModel?.trim() || null;
  const model = manual ?? (query.model?.trim() || null);
  const latest = latestPacks(packs).filter((p) => !query.family || p.family === query.family);
  if (!model) return { status: 'needs_input', reason: 'unknown_model', candidates: latest };

  const byModel = latest.filter(p => modelIn(p, model) !== undefined);
  if (byModel.length === 0) return { status: 'needs_input', reason: 'unknown_model', candidates: [] };

  const serial = query.serialNumber?.trim() || null;
  if (!serial) return { status: 'needs_input', reason: 'missing_serial', candidates: byModel };

  const fitting = byModel.filter((p) => serialFits(p, serial));
  if (fitting.length === 0) return { status: 'needs_input', reason: 'serial_mismatch', candidates: byModel };
  if (fitting.length > 1) return { status: 'needs_input', reason: 'ambiguous', candidates: fitting };

  const pack = fitting[0];
  return {
    status: 'matched', pack, model: modelIn(pack, model) ?? model,
    source: manual ? 'manual' : 'nameplate',
  };
}
