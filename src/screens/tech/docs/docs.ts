import { documentEvidence } from '../../../ai/decision/evidence';
import type { AppContext } from '../../../app/context.svelte';
import { docsForModel, type DocTarget } from '../../../domain/docs/library';
import type { DevicePack, DocLibraryEntry, FieldAction } from '../../../domain';
import { UnknownPackVersionError, type StopHit } from '../../../rules/stop';
import { cardStopInput, codesIn } from '../../../rules/cardStop';
import { loadPageTexts } from '../../../ai/ask-manual/answer';
import { caseGate } from '../../../ai/decision/caseGate';
import type { VisitCase } from '../case/visit';
import { readDocsContext } from './context';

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
  const models = devices.map(device => device.model);
  const target = pack ? { manufacturer: pack.manufacturer, networkId, model } : null;
  const library = target && pack && devices.length === 1 ? docsForModel(entries.filter(entry => pack.docIds.includes(entry.id)), target) : [];
  const documents = await Promise.all(entries.filter(entry => devices.some(device => device.pack?.docIds.includes(entry.id))
    && entry.source === 'library' && entry.status === 'verified').map(async entry => ({
      entry, pdf: null, pages: await loadPages(entry).catch(() => null),
    })));
  const inputs = devices.flatMap(device => device.pack ? observations.map(card => cardStopInput(device.pack!, card)) : []);
  const approved = pack ? liveActions ?? await repo.list('fieldActions', { packId: pack.id, status: 'approved' }) : [];
  const stock = approved.some(a => a.parts.length) ? await repo.list('partStock', { networkId }) : [];
  const catalogue = pack && target ? { actions: approved, pack, stock, library, documents } : undefined;
  let gate;
  try {
    gate = caseGate({ observations: inputs, models, retained, catalogue, target: target ?? undefined,
      stopped: context.incomplete || decision?.kind === 'stop' || devices.some(d => !d.pack?.models.includes(d.model)) });
  } catch (error) {
    if (!(error instanceof UnknownPackVersionError)) throw error;
    gate = caseGate({ observations: [], models, stopped: true });
  }
  const { conflictingModels, verdict } = gate;
  const repairBlocked = gate.repairBlocked || retained.some(id => !verdict.stopRuleIds.includes(id));
  const stops = verdict.hits.map(({ source, ...hit }) => {
    const match = devices.find(device => device.pack && caseGate({ observations: [cardStopInput(device.pack, { symptom: null, severity: null })], retained: [hit.ruleId] }).verdict.hits.length);
    const docs = match?.pack ? docsForModel(entries.filter(entry => match.pack!.docIds.includes(entry.id)), { model: match.model, manufacturer: match.pack.manufacturer, networkId }) : [];
    return { ...hit, citation: documentEvidence(documents.filter(d => docs.includes(d.entry))).citation(source) };
  });
  const errorCodes = [...new Set([...symptomCodes(symptom), ...inputs.flatMap(input => input.errorCodes)])];
  const outside = target ? entries.filter(e => e.source === 'web_search' && e.status === 'proposed'
    && e.models.some(m => norm(m) === norm(target.model))) : [];
  const chosen = decision?.fieldActionId ?? null;
  const actions = repairBlocked ? [] : gate.actions.flatMap(documentEvidence(documents).verifyAction)
    .sort((a, b) => Number(b.id === chosen) - Number(a.id === chosen));
  const checks = faultChecks(actions, errorCodes, chosen);
  return { visit, contactNames, model, pack, target: conflictingModels.length ? null : target, symptom, errorCodes, library, outside, stops, conflictingModels, repairBlocked, checks, actions };
}

/** Link to a document page; only web addresses and same-origin paths are linked. */
export function pageHref(url: string, page: number | null): string | undefined {
  if (!/^(https?:\/\/|\/(?!\/))/i.test(url)) return undefined;
  return url.split('#')[0] + (page ? `#page=${page}` : '');
}

/** Hosted copy of a same-origin demo document, so the cloud model can read it through URL context. */
export const HOSTING_ORIGIN = 'https://hybrid-inspect-2026.web.app';
export const hostedUrl = (url: string) => (url.startsWith('/') ? HOSTING_ORIGIN + url : url);
