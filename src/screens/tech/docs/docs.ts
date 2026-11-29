import type { AppContext } from '../../../app/context.svelte';
import { docsForModel, type DocTarget } from '../../../domain/docs/library';
import type { DevicePack, DocLibraryEntry, FieldAction } from '../../../domain';
import { evaluateStopRules, UnknownPackVersionError, type StopHit } from '../../../rules/stop';
import { cardStopInput, codesIn } from '../../../rules/cardStop';
import { loadPageTexts, type PageLoader } from '../../../ai/ask-manual/answer';
import { packEvidence } from './evidence';
import type { VisitCase } from '../case/visit';
import { readDocsContext, type IdentifiedDevice, type Observation } from './context';

export interface CaseDocs {
  visit: VisitCase | null;
  contactNames: string[];
  model: string;
  pack: DevicePack | null;
  target: DocTarget | null;
  symptom: string;
  errorCodes: string[];
  /** Verified library documents of the device's manufacturer and model; the only ones answers may use. */
  library: DocLibraryEntry[];
  /** Web-search finds for the model that the network has not verified. */
  outside: DocLibraryEntry[];
  /** Stop rules of the pack that match the reported fault. */
  stops: (Omit<StopHit, 'source'> & { citation: { docId: string; url: string; title: string; pdfPage: number; quote: string } | null })[];
  conflictingModels: string[];
  repairBlocked: boolean;
  /** Readings to take for the actions that fit the fault, each with the manual page that sets the limit. */
  checks: { key: string; title: string; docId: string | null; url: string; source: { pdfPage: number; quote: string } }[];
  /** Approved catalog actions of the pack; the action the case decision chose comes first. */
  actions: FieldAction[];
}

const norm = (s: string) => s.trim().toLowerCase();

/** Display codes in the symptom ("E-HP", "E21"): short upper-case tokens with a dash or a digit. */
export function symptomCodes(symptom: string): string[] {
  return [...new Set(symptom.toUpperCase().match(/\b[A-Z]{1,3}-?[A-Z0-9]{1,4}\b/g) ?? [])].filter((c) => /[-\d]/.test(c));
}

/** Actions chosen for the case or citing a code from the symptom; their thresholds are what to check. */
export function faultChecks(actions: readonly FieldAction[], codes: readonly string[], chosen: string | null): CaseDocs['checks'] {
  return actions
    .filter((a) => a.id === chosen || codesIn(a.source.quote, codes).length > 0)
    .flatMap((a) => (a.thresholds ?? []).map((t, i) => ({ key: `${a.id}-${i}`, title: a.displayCode ? `${a.displayCode} · ${a.title}` : a.title, docId: a.source.docId, url: a.source.url, source: t.source })));
}

/** Evaluate each report with its own severity. A later card cannot clear a rule matched by another source. */
async function checkDevice(
  { model, pack }: IdentifiedDevice, networkId: string, entries: DocLibraryEntry[], loadPages: PageLoader,
  observations: Observation[], retained: string[],
) {
  const target = pack && { manufacturer: pack.manufacturer, networkId, model };
  const library = pack && target ? docsForModel(entries.filter(e => pack.docIds.includes(e.id)), target) : [];
  const evidence = await packEvidence(library, loadPages);
  const hits = new Map<string, StopHit>();
  const codes = new Set<string>();
  let blocked = !pack?.models.includes(model);
  if (pack) {
    try {
      for (const observation of observations) {
        const input = cardStopInput(pack, observation);
        for (const code of input.errorCodes) codes.add(code);
        const verdict = evaluateStopRules(input, null, undefined, retained);
        if (verdict.kind) blocked = true;
        for (const hit of verdict.hits) hits.set(hit.ruleId, hit);
      }
    } catch (error) {
      if (!(error instanceof UnknownPackVersionError)) throw error;
      blocked = true;
    }
  }
  const stops = [...hits.values()].map(({ source, ...hit }) => ({ ...hit, citation: evidence.citation(source) }));
  return { target, library, evidence, stops, codes, blocked };
}

/** Documents, fault checks and catalog actions for the open case; null when there is no case. */
export async function readCaseDocs(app: AppContext, loadPages = loadPageTexts, liveActions?: FieldAction[]): Promise<CaseDocs | null> {
  const context = await readDocsContext(app);
  if (!context) return null;
  const { visit, contactNames, devices, networkId, symptom, observations } = context;
  const { model, pack } = devices[0];
  const { repo } = app;
  const decision = visit?.shared?.decision;
  const retained = decision?.stopRuleIds ?? [];
  const entries = await repo.list('docLibrary', { networkId });
  const checked = await Promise.all(devices.map(device => checkDevice(device, networkId, entries, loadPages, observations, retained)));
  const conflictingModels = devices.length > 1 ? devices.map(device => device.model) : [];
  const stops = [...new Map(checked.flatMap(d => d.stops).map(hit => [hit.ruleId, hit])).values()];
  const repairBlocked = context.incomplete || !!conflictingModels.length || checked.some(d => d.blocked) || decision?.kind === 'stop'
    || retained.some(id => !stops.some(hit => hit.ruleId === id));
  const target = conflictingModels.length ? null : checked[0].target;
  const library = target ? checked[0].library : [];
  const errorCodes = [...new Set([...symptomCodes(symptom), ...checked.flatMap(d => [...d.codes])])];
  const outside = target ? entries.filter(e => e.source === 'web_search' && e.status === 'proposed'
    && e.models.some(m => norm(m) === norm(target.model))) : [];
  const chosen = decision?.fieldActionId ?? null;
  let actions: FieldAction[] = [];
  if (pack && !repairBlocked) {
    // Firestore only allows a technician to query approved actions.
    const approved = liveActions?.filter(a => a.packId === pack.id && a.status === 'approved')
      ?? await repo.list('fieldActions', { packId: pack.id, status: 'approved' });
    const stock = approved.some(a => a.parts.length) ? await repo.list('partStock', { networkId }) : [];
    const fittingParts = new Set(stock.map(part => part.partNumber));
    for (const part of stock) {
      if (!part.fits.includes(model)) fittingParts.delete(part.partNumber);
    }
    actions = approved.filter(a => a.filterBy.manufacturer === pack.manufacturer && a.filterBy.family === pack.family
      && a.parts.every(part => fittingParts.has(part.partNumber)))
      .flatMap(checked[0].evidence.verifyAction).sort((a, b) => Number(b.id === chosen) - Number(a.id === chosen));
  }
  const checks = faultChecks(actions, errorCodes, chosen);
  return { visit, contactNames, model, pack, target, symptom, errorCodes, library, outside, stops, conflictingModels, repairBlocked, checks, actions };
}

/** Link to a document page; only web addresses and same-origin paths are linked. */
export function pageHref(url: string, page: number | null): string | undefined {
  if (!/^(https?:\/\/|\/(?!\/))/i.test(url)) return undefined;
  return url.split('#')[0] + (page ? `#page=${page}` : '');
}

/** Hosted copy of a same-origin demo document, so the cloud model can read it through URL context. */
export const HOSTING_ORIGIN = 'https://hybrid-inspect-2026.web.app';
export const hostedUrl = (url: string) => (url.startsWith('/') ? HOSTING_ORIGIN + url : url);
