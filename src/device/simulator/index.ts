/**
 * In-browser simulator of the fictional RB-HP-1 controller. It answers identify and read in the
 * RB-HP-1 export format and applies only the writes the approved device profile allows; a refused
 * write leaves the state untouched. Every identify, read and write lands in {@link DeviceSimulator.journal}.
 */
import {
  EXPORT_FORMAT, EXPORT_VERSION, checkWrite, matchesProfile, parseDeviceProfile, readExport, readings,
  type DeviceExport, type DeviceProfile, type ExportEntry, type WriteCheck,
} from '../../domain/device-profile';

/** Source label for anything the simulator produces; the UI must show it, never "device". */
export const SIMULATED_SOURCE = 'simulated' as const;

export interface JournalEntry {
  at: string;
  /** `service`: a person confirmed physical work of a field action; `key` is the action id, `value` who confirmed. */
  op: 'identify' | 'read' | 'write' | 'service';
  key?: string;
  value?: string;
  ok: boolean;
  reason?: string;
}

export interface DeviceSimulator {
  readonly source: typeof SIMULATED_SOURCE;
  readonly profile: DeviceProfile;
  readonly journal: readonly JournalEntry[];
  identify(): DeviceExport['identify'];
  /** Current values of the `read` section, keyed like {@link readings}. */
  read(): Record<string, string>;
  /** Current state as an RB-HP-1 export, parseable by `readExport`. */
  exportText(): string;
  write(key: string, value: string): WriteCheck;
  /**
   * Applies the sensor readings the physical work of a field action leaves behind, after a person
   * confirmed it. Faults, modes and counters change only through {@link write}.
   */
  service(effect: ServiceEffect, confirmedBy: string): WriteCheck;
}

/** Sensor readings after the physical work of one field action, kept as data next to the profile. */
export interface ServiceEffect {
  actionId: string;
  label: string;
  readings: Record<string, string>;
}

const NUMBER = /^-?\d{1,6}(\.\d{1,4})?$/;

/** Accepts only numeric `sensor.*` readings the profile describes, so an effect can never clear a fault. */
export function parseServiceEffects(x: unknown, profile: DeviceProfile): ServiceEffect[] {
  const data = x as { format?: unknown; effects?: unknown };
  if (data?.format !== EXPORT_FORMAT || !Array.isArray(data.effects)) throw new Error('not an RB-HP-1 service file');
  const known = new Set(profile.readings.map((r) => r.key));
  return data.effects.map((e: { actionId?: unknown; label?: unknown; readings?: unknown }, i) => {
    const entries = Object.entries((e.readings ?? {}) as Record<string, unknown>);
    if (typeof e.actionId !== 'string' || !e.actionId || typeof e.label !== 'string' || !e.label || !entries.length) {
      throw new Error(`effect ${i} needs actionId, label and readings`);
    }
    for (const [k, v] of entries) {
      if (!k.startsWith('sensor.') || !known.has(k) || typeof v !== 'string' || !NUMBER.test(v)) {
        throw new Error(`effect ${i}: ${k} is not a numeric sensor reading of the profile`);
      }
    }
    return { actionId: e.actionId, label: e.label, readings: Object.fromEntries(entries) as Record<string, string> };
  });
}

type Effect = (value: string, set: (readKey: string, v: string) => void, current: Record<string, string>) => void;

/** What each writable setting does to the readings. A setting without an effect is refused. */
const EFFECTS: Record<string, Effect> = {
  'fault.reset': (_v, set, cur) => {
    set('fault.active', 'none');
    const [last, ...rest] = (cur['fault.history'] ?? '').split(';').filter(Boolean);
    if (last && !last.endsWith('/cleared')) set('fault.history', [`${last}/cleared`, ...rest].join(';'));
  },
  'state.mode': (v, set) => {
    set('state.mode', v);
    set('state.compressor', v === 'heating' ? 'on' : 'off');
  },
  'setting.flow_setpoint_c': (v, set) => set('setting.flow_setpoint_c', v),
  'setting.pump_speed_pct': (v, set) => set('setting.pump_speed_pct', v),
};

export function createSimulator(
  profile: DeviceProfile,
  initialExport: string,
  now: () => string = () => new Date().toISOString(),
): DeviceSimulator {
  const start = readExport(initialExport);
  if (!matchesProfile(profile, start)) throw new Error('export does not match the device profile');
  const entries: ExportEntry[] = start.entries.map((e) => ({ ...e }));
  const journal: JournalEntry[] = [];
  const current = () => readings({ ...start, entries });

  return {
    source: SIMULATED_SOURCE,
    profile,
    journal,
    identify() {
      journal.push({ at: now(), op: 'identify', ok: true });
      return { ...start.identify };
    },
    read() {
      journal.push({ at: now(), op: 'read', ok: true });
      return current();
    },
    exportText() {
      journal.push({ at: now(), op: 'read', ok: true });
      return [
        `${EXPORT_FORMAT} EXPORT ${EXPORT_VERSION}`,
        `# Simulated export of a fictional controller (source: ${SIMULATED_SOURCE}).`,
        ...entries.map((e) => `${e.section}.${e.key}=${e.value}`),
        '',
      ].join('\n');
    },
    write(key, value) {
      const cur = current();
      let result = checkWrite(profile, cur, key, value);
      const effect = EFFECTS[key];
      if (result.ok && !effect) result = { ok: false, reason: `the simulator cannot apply ${key}` };
      if (result.ok) {
        const pending = new Map<string, string>();
        effect(value, (k, v) => pending.set(k, v), cur);
        for (const [k, v] of pending) {
          const e = entries.find((x) => x.section === 'read' && x.key === k);
          if (e) e.value = v;
          else entries.push({ section: 'read', key: k, value: v, line: 0 });
        }
      }
      journal.push({ at: now(), op: 'write', key, value, ok: result.ok, ...(result.ok ? {} : { reason: result.reason }) });
      return result;
    },
    service(effect, confirmedBy) {
      let result: WriteCheck = { ok: true };
      try {
        [effect] = parseServiceEffects({ format: EXPORT_FORMAT, effects: [effect] }, profile);
      } catch (e) {
        result = { ok: false, reason: e instanceof Error ? e.message : String(e) };
      }
      if (result.ok && !confirmedBy.trim()) result = { ok: false, reason: 'physical work needs a person to confirm it' };
      if (result.ok) {
        for (const [k, v] of Object.entries(effect.readings)) {
          const e = entries.find((x) => x.section === 'read' && x.key === k);
          if (e) e.value = v;
          else entries.push({ section: 'read', key: k, value: v, line: 0 });
        }
      }
      journal.push({ at: now(), op: 'service', key: effect.actionId, value: confirmedBy, ok: result.ok, ...(result.ok ? {} : { reason: result.reason }) });
      return result;
    },
  };
}

/** Loads the demo profile and the before-repair export and starts the simulator: the one-click path. */
export async function startDemoSimulator(
  fetchFn: typeof fetch = fetch,
  base = `${import.meta.env.BASE_URL}demo/devices/`,
): Promise<DeviceSimulator> {
  const get = async (name: string) => {
    const res = await fetchFn(`${base}${name}`);
    if (!res.ok) throw new Error(`cannot load ${name}: ${res.status}`);
    return res.text();
  };
  const [profileText, exportText] = await Promise.all([get('rb-hp-1.profile.json'), get('rb-hp-1-before.txt')]);
  return createSimulator(parseDeviceProfile(JSON.parse(profileText)), exportText);
}
