/**
 * One station session shared by the five step routes, so moving between L1–L5 keeps the import,
 * the simulator and the write results. A reload starts again at step 1: nothing of the raw export
 * is persisted.
 */
import type { AuditContext } from '../../../data/audit/events';
import type { Repository } from '../../../data/repository';
import type { DevicePack, FieldAction } from '../../../domain';
import { parseDeviceProfile, type DeviceProfile } from '../../../domain/device-profile';
import { approveDiagnosticCard, buildDiagnosticCard, type DiagnosticCard } from '../../../ai/device-diagnosis/diagnose';
import { proposeCommands, type ExecuteResult, type Proposal } from '../../../device/control';
import { executeAudited } from '../../../device/control/audit';
import { importExportText, type ImportedExport } from '../../../device/import';
import { sanitizeExport, type SanitizedExport } from '../../../device/sanitize/sanitize';
import { createSimulator, type DeviceSimulator } from '../../../device/simulator';

export const DEMO_EXPORT = 'rb-hp-1-before.txt';
const BASE = `${import.meta.env.BASE_URL}demo/devices/`;

// Raw state: the diagnostic card is frozen and approved by identity, so it must never be proxied.
class Station {
  profile = $state.raw<DeviceProfile | null>(null);
  imported = $state.raw<ImportedExport | null>(null);
  simulator = $state.raw<DeviceSimulator | null>(null);
  clean = $state.raw<SanitizedExport | null>(null);
  card = $state.raw<DiagnosticCard | null>(null);
  approved = $state(false);
  proposals = $state.raw<Proposal[]>([]);
  /** Readings when the proposals were made; the write re-reads before it changes anything. */
  current = $state.raw<Record<string, string> | null>(null);
  results = $state.raw<ExecuteResult[]>([]);
  before = $state.raw<Record<string, string> | null>(null);
  after = $state.raw<Record<string, string> | null>(null);
  busy = $state(false);
  error = $state<string | null>(null);
}

export const station = new Station();

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function run(work: () => Promise<void>): Promise<boolean> {
  if (station.busy) return false;
  station.busy = true;
  station.error = null;
  try {
    await work();
    return true;
  } catch (e) {
    station.error = message(e);
    return false;
  } finally {
    station.busy = false;
  }
}

/** L1: reads the demo export of the fictional controller and starts the simulator from the same text. */
export function connect(fetchFn: typeof fetch = fetch) {
  if (station.imported) return Promise.resolve(true);
  return run(async () => {
    const get = async (name: string) => {
      const res = await fetchFn(`${BASE}${name}`);
      if (!res.ok) throw new Error(`Cannot load ${name}.`);
      return res.text();
    };
    const [profileText, text] = await Promise.all([get('rb-hp-1.profile.json'), get(DEMO_EXPORT)]);
    const profile = parseDeviceProfile(JSON.parse(profileText));
    const imported = importExportText(text, { kind: 'file', name: DEMO_EXPORT });
    if (!imported.ok) throw new Error(imported.message);
    station.profile = profile;
    station.imported = imported.value;
    station.simulator = createSimulator(profile, text);
  });
}

/** L1 → L2: cleans the log on the laptop and builds the card that may leave it. Runs on a click (model gesture). */
export function sanitize(pack: DevicePack) {
  return run(async () => {
    const { imported, profile } = station;
    if (!imported || !profile) throw new Error('Read the controller first.');
    const clean = await sanitizeExport(imported);
    station.clean = clean;
    station.card = buildDiagnosticCard(clean, profile, pack);
    station.approved = false;
  });
}

/** L2 → L3: the technician approves exactly the card shown on screen. */
export function approve() {
  if (!station.card) return false;
  approveDiagnosticCard(station.card);
  station.approved = true;
  return true;
}

/** L3 → L4: one read of the simulator and the commands the approved action may propose on it. */
export function prepareWrite(action: FieldAction) {
  const { profile, simulator } = station;
  if (!profile || !simulator) return false;
  station.error = null;
  try {
    const current = simulator.read();
    station.proposals = proposeCommands(action, profile, current);
    station.current = current;
    return station.proposals.length > 0;
  } catch (e) {
    station.error = message(e);
    return false;
  }
}

/** L4: writes the confirmed proposals in order, each audited, and stops at the first one not written. */
export function write(repo: Repository, ctx: AuditContext, deviceId: string, by: string) {
  return run(async () => {
    const { simulator, proposals: list } = station;
    if (!simulator || !list.length) throw new Error('Nothing to write.');
    const results: ExecuteResult[] = [];
    for (const proposal of list) {
      const { result } = await executeAudited(repo, ctx, deviceId, simulator, proposal, { confirmed: true, by });
      results.push(result);
      if (result.status !== 'written') break;
    }
    station.results = results;
    const first = results[0];
    const last = results.at(-1)!;
    if (last.status !== 'written') throw new Error(last.reason);
    station.before = 'before' in first ? first.before : null;
    station.after = last.after;
  });
}
