import type { AppContext } from '../../../app/context.svelte';
import { packForCard } from '../../../ai/identify/fault';
import type { DevicePack, ServiceCardRecord } from '../../../domain';
import { canonicalModel, matchPack, latestPacks } from '../../../domain/packs/match';
import { readVisitCase, type VisitCase } from '../case/visit';
import { loadDirectory } from '../customers/directory';
import { currentJob } from '../job/jobs';

export type Observation = Pick<ServiceCardRecord, 'symptom' | 'severity'>;
export type IdentifiedDevice = { model: string; pack: DevicePack | null };

interface DocsContext {
  visit: VisitCase | null;
  contactNames: string[];
  devices: IdentifiedDevice[];
  networkId: string;
  symptom: string;
  observations: Observation[];
  incomplete: boolean;
}

const words = (text: string) => text.toUpperCase().match(/[\p{L}\p{N}-]+/gu) ?? [];

/** Consume the longest model name at each position, so a variant and a separately named device stay distinct. */
function modelsIn(description: string, packs: DevicePack[]): string[] {
  const exact = packs.flatMap(pack => canonicalModel(pack, description) ?? []);
  if (exact.length) return [...new Set(exact)];
  const tokens = words(description);
  const models = packs.flatMap(pack => pack.models.map(model => ({ model, tokens: words(model) })))
    .filter(m => m.tokens.length).sort((a, b) => b.tokens.length - a.tokens.length);
  const matches = new Set<string>();
  for (let i = 0; i < tokens.length; i++) {
    const match = models.find(m => m.tokens.every((word, j) => tokens[i + j] === word));
    if (match) {
      matches.add(match.model);
      i += match.tokens.length - 1;
    }
  }
  return [...matches];
}

/** Read the visit assignment before combining device identities or safety evidence from the case. */
export async function readDocsContext(app: AppContext): Promise<DocsContext | null> {
  if (!app.technicianId) return null;
  let incomplete = false;
  function unavailable() {
    incomplete = true;
    return null;
  }
  const draft = await app.drafts.load(app.activeCaseId).catch(unavailable);
  const local = draft && !draft.workOrderId && !draft.visitId && !draft.deviceId;
  let visit: VisitCase | null = null;
  if (!local || (await app.repo.list('cases', { id: app.activeCaseId, technicianId: app.technicianId })).length) {
    visit = await readVisitCase(app, draft);
    if (!visit && draft) return null;
  }
  const directory = !visit && app.session.can('customer.local') ? await loadDirectory(app).catch(unavailable) : null;
  const job = directory && currentJob(directory, null, app.activeCaseId);
  if (!visit && !job && !draft?.card.equipment) return null;
  const packs = latestPacks(await app.repo.list('devicePacks'));
  const devices = new Map<string, IdentifiedDevice>();
  function addModel(model: string, pack = packForCard(matchPack(packs, { model, serialNumber: null }))) {
    if (!devices.has(model)) devices.set(model, { model, pack });
  }
  if (visit) {
    const assignedPack = packs.find(p => p.id === visit.device.packId) ?? null;
    const assignedModel = assignedPack ? canonicalModel(assignedPack, visit.device.model) : null;
    addModel(assignedModel ?? visit.device.model, assignedPack);
  }
  if (job) for (const model of modelsIn(job.device, packs)) addModel(model);
  const shared = visit?.shared?.payload;
  const card = draft?.card;
  for (const name of [shared?.device.model, shared?.card.equipment, card?.equipment]) {
    if (!name?.trim()) continue;
    const matches = modelsIn(name, packs);
    for (const model of matches.length ? matches : [name.trim()]) addModel(model);
  }
  if (!devices.size || (!visit && ![...devices.values()].some(d => d.pack))) return null;
  const report = visit?.order.reportedSymptom ?? job?.fault ?? '';
  const observations: Observation[] = [{ symptom: report, severity: null }];
  for (const source of [card, shared?.card, draft?.review?.card]) {
    if (source) observations.push({ symptom: source.symptom, severity: source.severity });
  }
  // Local notes are safety evidence only; the display and community query use the reported symptom.
  for (const note of [draft?.note, job?.note]) {
    if (note) observations.push({ symptom: note, severity: null });
  }
  return {
    contactNames: [draft?.site, visit?.order.site, shared?.site].flatMap(site => site?.contactName ? [site.contactName] : []),
    visit, devices: [...devices.values()], networkId: app.session.membership.networkId,
    symptom: shared?.card.symptom || card?.symptom || report, observations, incomplete,
  };
}
