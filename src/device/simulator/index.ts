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
  op: 'identify' | 'read' | 'write';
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
