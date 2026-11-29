import type { AppContext } from '../../../app/context.svelte';
import { packForCard } from '../../../ai/identify/fault';
import type { ActiveCaseDraft, DevicePack, ServiceCardRecord } from '../../../domain';
import { canonicalModel, matchPack, latestPacks } from '../../../domain/packs/match';
import { readVisitCase, type VisitCase } from '../case/visit';
import { loadDirectory } from '../customers/directory';
import { currentJob } from '../job/jobs';

interface DocsContext {
  visit: VisitCase | null;
  contactNames: string[];
  pack: DevicePack | null;
  networkId: string;
  model: string;
  symptom: string;
  severity: ServiceCardRecord['severity'];
}

const words = (text: string) => text.toUpperCase().match(/[\p{L}\p{N}-]+/gu)?.join(' ') ?? '';

/** A job's free-form device description must identify one catalogue model unambiguously. */
function jobModel(description: string, packs: DevicePack[]): string | null {
  const label = ' ' + words(description) + ' ';
  const matches = new Set(latestPacks(packs).flatMap(pack => pack.models.filter(model => label.includes(' ' + words(model) + ' '))));
  return matches.size === 1 ? Array.from(matches)[0] : null;
}

async function localContext(app: AppContext, draft: ActiveCaseDraft | null): Promise<DocsContext | null> {
  const { repo, session, activeCaseId } = app;
  const card = draft?.card;
  const needsJob = !card?.equipment || !card.symptom;
  const job = needsJob && session.can('customer.local')
    ? currentJob(await loadDirectory(app), null, activeCaseId) : null;
  if (!card?.equipment && !job) return null;
  const packs = await repo.list('devicePacks');
  const model = card?.equipment || (job && jobModel(job.device, packs));
  if (!model) return null;
  const match = matchPack(packs, { model, serialNumber: card?.serialNumber ?? null });
  const pack = packForCard(match);
  if (!pack) return null;
  return {
    visit: null, contactNames: draft?.site?.contactName ? [draft.site.contactName] : [], pack, networkId: session.membership.networkId, model: canonicalModel(pack, model)!,
    symptom: card?.symptom || job?.fault || '', severity: card?.severity ?? null,
  };
}

/** Unassigned local drafts use the same recognized pack as Check. Bound visits retain their assignment checks. */
export async function readDocsContext(app: AppContext): Promise<DocsContext | null> {
  if (!app.technicianId) return null;
  const draft = await app.drafts.load(app.activeCaseId).catch(() => null);
  if (draft && !draft.workOrderId && !draft.visitId && !draft.deviceId) {
    // A stale local copy must never hide a stop retained on an approved case.
    const shared = await app.repo.list('cases', { id: app.activeCaseId, technicianId: app.technicianId });
    if (!shared.length) return localContext(app, draft);
  }

  const visit = await readVisitCase(app);
  if (!visit) return draft ? null : localContext(app, null);
  const { device, shared, order } = visit;
  const card = shared?.payload.card ?? visit.draft?.card;
  return {
    contactNames: [draft?.site, order.site, shared?.payload.site].flatMap(site => site?.contactName ? [site.contactName] : []),
    visit, pack: await app.repo.get('devicePacks', device.packId), networkId: device.networkId, model: device.model,
    symptom: card?.symptom ?? order.reportedSymptom, severity: card?.severity ?? null,
  };
}
