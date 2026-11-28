/**
 * RB-HP-1: an open, line-based export format of a fictional heat pump controller, and the device
 * profile a network knowledge engineer approves before the simulator may change anything.
 *
 * Export grammar (UTF-8, one entry per line):
 *   line 1      `RB-HP-1 EXPORT <version>`
 *   blank lines and lines starting with `#` are ignored
 *   every other `<section>.<key>=<value>`, section is one of {@link EXPORT_SECTIONS}
 * Values are raw text up to the end of the line; a key appears at most once.
 */
import { FIELD_ACTION_STATUSES } from '../vocab';
import { arr, id, isoDate, nullable, num, obj, oneOf, parse, str, type Infer } from '../spec';

export const EXPORT_FORMAT = 'RB-HP-1';
export const EXPORT_VERSION = '1';
/** `config` and `note` carry site and personal data and never leave the laptop unsanitized. */
export const EXPORT_SECTIONS = ['identify', 'read', 'config', 'note'] as const;
export type ExportSection = (typeof EXPORT_SECTIONS)[number];
/** Keys the `identify` answer must contain to select a device pack. */
export const IDENTIFY_KEYS = ['manufacturer', 'model', 'serial', 'firmware'] as const;

export interface ExportEntry {
  section: ExportSection;
  key: string;
  value: string;
  /** 1-based line in the source file, so a reading can point back to its origin. */
  line: number;
}

export interface DeviceExport {
  version: string;
  identify: Record<(typeof IDENTIFY_KEYS)[number], string>;
  entries: ExportEntry[];
}

export class DeviceExportError extends Error {
  constructor(readonly line: number, message: string) {
    super(`line ${line}: ${message}`);
    this.name = 'DeviceExportError';
  }
}

/** Reads an RB-HP-1 export; throws {@link DeviceExportError} at the first malformed line. */
export function readExport(text: string): DeviceExport {
  const lines = text.split(/\r?\n/);
  const header = new RegExp(`^${EXPORT_FORMAT} EXPORT (\\S+)$`).exec(lines[0] ?? '');
  if (!header) throw new DeviceExportError(1, `expected "${EXPORT_FORMAT} EXPORT <version>"`);
  if (header[1] !== EXPORT_VERSION) throw new DeviceExportError(1, `unsupported version ${header[1]}`);

  const entries: ExportEntry[] = [];
  const seen = new Set<string>();
  lines.slice(1).forEach((raw, i) => {
    const line = i + 2;
    if (raw.trim() === '' || raw.startsWith('#')) return;
    const m = /^([a-z]+)\.([a-z0-9_.]+)=(.*)$/.exec(raw);
    if (!m) throw new DeviceExportError(line, 'expected <section>.<key>=<value>');
    const section = m[1] as ExportSection;
    if (!EXPORT_SECTIONS.includes(section)) throw new DeviceExportError(line, `unknown section ${m[1]}`);
    const full = `${section}.${m[2]}`;
    if (seen.has(full)) throw new DeviceExportError(line, `duplicate key ${full}`);
    seen.add(full);
    entries.push({ section, key: m[2], value: m[3], line });
  });

  const identify = Object.fromEntries(
    IDENTIFY_KEYS.map((k) => {
      const e = entries.find((x) => x.section === 'identify' && x.key === k);
      if (!e || e.value === '') throw new DeviceExportError(1, `missing identify.${k}`);
      return [k, e.value];
    }),
  ) as DeviceExport['identify'];
  return { version: header[1], identify, entries };
}

/** Values of the `read` section by key. */
export const readings = (x: DeviceExport): Record<string, string> =>
  Object.fromEntries(x.entries.filter((e) => e.section === 'read').map((e) => [e.key, e.value]));

const ConditionSpec = obj({
  reading: str(1),
  op: oneOf(['eq', 'lt', 'gt'] as const),
  value: str(1),
  why: str(1),
});

export const DeviceProfileSpec = obj({
  id: id(),
  format: oneOf([EXPORT_FORMAT] as const),
  packId: id(),
  /** Matched against the `identify` answer. */
  identify: obj({ manufacturer: str(1), models: arr(str(1), 1), firmware: arr(str(1), 1) }),
  readings: arr(obj({ key: str(1), unit: nullable(str(1)), description: str(1) }), 1),
  /** Every writable setting carries a range, a value list or a condition the simulator enforces. */
  settings: arr(
    obj({
      key: str(1),
      description: str(1),
      unit: nullable(str(1)),
      range: nullable(obj({ min: num(), max: num(), step: num(0) })),
      allowed: nullable(arr(str(1), 1)),
      conditions: arr(ConditionSpec),
    }),
    1,
  ),
  /** Key prefixes that are never written, whatever an action or a model asks. */
  forbiddenWrites: arr(obj({ prefix: str(1), why: str(1) }), 1),
  status: oneOf(FIELD_ACTION_STATUSES),
  draftedBy: obj({ origin: oneOf(['on_device', 'in_cloud', 'manual', 'demo_fixture'] as const), at: isoDate() }),
  approvedBy: nullable(obj({ engineerId: id(), at: isoDate() })),
  version: str(1),
});
export type DeviceProfile = Infer<typeof DeviceProfileSpec>;
export type DeviceSetting = DeviceProfile['settings'][number];

/** Parses a profile and rejects a setting that has neither a limit nor a condition. */
export function parseDeviceProfile(x: unknown): DeviceProfile {
  const p = parse(DeviceProfileSpec, x, '$profile');
  for (const s of p.settings) {
    if (!s.range && !s.allowed && s.conditions.length === 0) {
      throw new Error(`setting ${s.key} has no range, allowed values or condition`);
    }
    if (p.forbiddenWrites.some((f) => s.key.startsWith(f.prefix))) {
      throw new Error(`setting ${s.key} is listed as a forbidden write`);
    }
  }
  return p;
}

export const matchesProfile = (p: DeviceProfile, x: DeviceExport): boolean =>
  p.identify.manufacturer === x.identify.manufacturer &&
  p.identify.models.includes(x.identify.model) &&
  p.identify.firmware.includes(x.identify.firmware);

export type WriteCheck = { ok: true } | { ok: false; reason: string };

/**
 * Whether `key=value` may be written to the simulator given current readings. Only an approved
 * profile allows writes; numbers compare numerically, everything else as text.
 */
export function checkWrite(p: DeviceProfile, current: Record<string, string>, key: string, value: string): WriteCheck {
  if (p.status !== 'approved' || !p.approvedBy) return { ok: false, reason: 'profile is not approved' };
  const forbidden = p.forbiddenWrites.find((f) => key.startsWith(f.prefix));
  if (forbidden) return { ok: false, reason: forbidden.why };
  const s = p.settings.find((x) => x.key === key);
  if (!s) return { ok: false, reason: `${key} is not a writable setting` };
  if (s.allowed && !s.allowed.includes(value)) return { ok: false, reason: `${key} accepts ${s.allowed.join(', ')}` };
  if (s.range) {
    const n = Number(value);
    const { min, max, step } = s.range;
    if (value.trim() === '' || !Number.isFinite(n) || n < min || n > max) {
      return { ok: false, reason: `${key} must be between ${min} and ${max}` };
    }
    if (step > 0 && Math.abs(Math.round((n - min) / step) * step - (n - min)) > 1e-9) {
      return { ok: false, reason: `${key} moves in steps of ${step}` };
    }
  }
  for (const c of s.conditions) {
    const r = current[c.reading];
    const met =
      r !== undefined &&
      (c.op === 'eq' ? r === c.value : c.op === 'lt' ? Number(r) < Number(c.value) : Number(r) > Number(c.value));
    if (!met) return { ok: false, reason: c.why };
  }
  return { ok: true };
}
