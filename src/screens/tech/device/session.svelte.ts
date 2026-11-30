import { strings as s } from './strings';
/**
 * One station session shared by the five step routes, so moving between L1–L5 keeps the import,
 * the simulator and the write results. A reload starts again at step 1: nothing of the raw export
 * is persisted.
 */
import type { AuditContext } from '../../../data/audit/events';
import type { Repository } from '../../../data/repository';
import type { DevicePack, FieldAction, SharedCase } from '../../../domain';
import { parseDeviceProfile, type DeviceProfile } from '../../../domain/device-profile';
import { approveDiagnosticCard, buildDiagnosticCard, diagnose, type DiagnosticCard } from '../../../ai/device-diagnosis/diagnose';
import { proposeCommands, type ExecuteResult, type Proposal } from '../../../device/control';
import { executeAudited } from '../../../device/control/audit';
import { importExportText, type ImportedExport } from '../../../device/import';
import { sanitizeExport, type SanitizedExport } from '../../../device/sanitize/sanitize';
import { createSimulator, parseServiceEffects, type DeviceSimulator, type ServiceEffect } from '../../../device/simulator';
import { runCloud } from '../../../lib/cloud/resilience';
import { ensureSignedIn } from '../../../lib/firebase/auth';
import { decisionInput } from '../approve/decision';

export type LiveDiagnosis = Awaited<ReturnType<typeof diagnose>>;

export const DEMO_EXPORT = 'rb-hp-1-before.txt';
const BASE = `${import.meta.env.BASE_URL}demo/devices/`;

// Raw state: the diagnostic card is frozen and approved by identity, so it must never be proxied.
class Station {
  profile = $state.raw<DeviceProfile | null>(null);
  imported = $state.raw<ImportedExport | null>(null);
  simulator = $state.raw<DeviceSimulator | null>(null);
  /** Readings the physical work of each catalogue action leaves behind (simulator data). */
  effects = $state.raw<ServiceEffect[]>([]);
  clean = $state.raw<SanitizedExport | null>(null);
  card = $state.raw<DiagnosticCard | null>(null);
  approved = $state(false);
  /** Cloud diagnosis of the approved card; null while the pack has no page text to verify quotes. */
  diagnosisCaseId = $state<string | null>(null);
  diagnosis = $state.raw<LiveDiagnosis | null>(null);
  /** Action whose physical work the technician confirmed on the simulator. */
  serviced = $state<string | null>(null);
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
      if (!res.ok) throw new Error(s.loadFailed(name));
      return res.text();
    };
    const [profileText, text, serviceText] = await Promise.all([get('rb-hp-1.profile.json'), get(DEMO_EXPORT), get('rb-hp-1.service.json')]);
    const profile = parseDeviceProfile(JSON.parse(profileText));
    station.effects = parseServiceEffects(JSON.parse(serviceText), profile);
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
    if (!imported || !profile) throw new Error(s.readFirst);
    const clean = await sanitizeExport(imported);
    station.clean = clean;
    station.card = buildDiagnosticCard(clean, profile, pack);
    station.approved = false;
    station.diagnosis = null;
  });
}

/** L2 → L3: the technician approves exactly the card shown on screen. */
export function approve() {
  if (!station.card) return false;
  approveDiagnosticCard(station.card);
  station.approved = true;
  return true;
}

/**
 * L2 → L3 with a live model: the approved card goes to the cloud diagnosis through the same
 * sign-in and resilience path as the case decision. A pack without page text cannot verify a
 * quote, so nothing is sent and the screen keeps the decision already stored on the case.
 */
export function diagnoseLive(repo: Repository, record: SharedCase, fixture: boolean) {
  return run(async () => {
    const card = station.card;
    if (!card || !station.approved || fixture) return;
    const input = await decisionInput(repo, record, null);
    if (!input.documents.some((d) => d.pdf && d.pages?.length)) return;
    station.diagnosisCaseId = null;
    station.diagnosis = await runCloud(async () => {
      if (navigator.onLine) await ensureSignedIn();
      return diagnose(card, input);
    });
    station.diagnosisCaseId = record.id;
  });
}

/** L4: the technician confirms the physical work of the action; the simulator journals it. */
export function service(effect: ServiceEffect, by: string) {
  const { simulator, profile } = station;
  if (!simulator || !profile || station.serviced === effect.actionId) return false;
  const result = simulator.service(effect, by);
  if (!result.ok) {
    station.error = result.reason;
    return false;
  }
  station.serviced = effect.actionId;
  station.current = simulator.read();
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
    station.before = current;
    station.serviced = null;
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
    if (!simulator || !list.length) throw new Error(s.nothingToWrite);
    const results: ExecuteResult[] = [];
    for (const proposal of list) {
      const { result } = await executeAudited(repo, ctx, deviceId, simulator, proposal, { confirmed: true, by });
      results.push(result);
      if (result.status !== 'written') break;
    }
    station.results = results;
    const last = results.at(-1)!;
    if (last.status !== 'written') throw new Error(last.reason);
    // `before` stays the read taken before the physical work, so the comparison shows its effect too.
    station.after = last.after;
  });
}
