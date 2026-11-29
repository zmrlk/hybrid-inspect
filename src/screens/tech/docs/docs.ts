import type { AppContext } from '../../../app/context.svelte';
import { docsForModel, docTarget, type DocTarget } from '../../../domain/docs/library';
import type { DevicePack, DocLibraryEntry, FieldAction } from '../../../domain';
import { evaluateStopRules, type StopHit } from '../../../rules/stop';
import { readVisitCase, type VisitCase } from '../case/visit';

export interface CaseDocs {
  visit: VisitCase;
  pack: DevicePack | null;
  target: DocTarget | null;
  symptom: string;
  errorCodes: string[];
  /** Verified library documents of the device's manufacturer and model; the only ones answers may use. */
  library: DocLibraryEntry[];
  /** Web-search finds for the model that the network has not verified. */
  outside: DocLibraryEntry[];
  /** Stop rules of the pack that match the reported fault. */
  stops: StopHit[];
  /** Readings to take for the actions that fit the fault, each with the manual page that sets the limit. */
  checks: { key: string; title: string; source: { pdfPage: number; quote: string } }[];
  /** Approved catalog actions of the pack; the action the case decision chose comes first. */
  actions: FieldAction[];
}

const norm = (s: string) => s.trim().toLowerCase();

/** Rule error codes that appear in the symptom as whole words ("E-LP", "e21"). */
export function codesIn(symptom: string, codes: readonly string[]): string[] {
  const text = ` ${symptom.toUpperCase().replace(/[^A-Z0-9-]+/g, ' ')} `;
  return [...new Set(codes.map((c) => c.trim().toUpperCase()))].filter((c) => text.includes(` ${c} `));
}

/** Display codes in the symptom ("E-HP", "E21"): short upper-case tokens with a dash or a digit. */
export function symptomCodes(symptom: string): string[] {
  return [...new Set(symptom.toUpperCase().match(/\b[A-Z]{1,3}-?[A-Z0-9]{1,4}\b/g) ?? [])].filter((c) => /[-\d]/.test(c));
}

/** Actions chosen for the case or citing a code from the symptom; their thresholds are what to check. */
export function faultChecks(actions: readonly FieldAction[], codes: readonly string[], chosen: string | null): CaseDocs['checks'] {
  return actions
    .filter((a) => a.id === chosen || codesIn(a.source.quote, codes).length > 0)
    .flatMap((a) => (a.thresholds ?? []).map((t, i) => ({ key: `${a.id}-${i}`, title: a.displayCode ? `${a.displayCode} · ${a.title}` : a.title, source: t.source })));
}

/** Documents, fault checks and catalog actions for the open case; null when there is no case. */
export async function readCaseDocs(app: AppContext): Promise<CaseDocs | null> {
  const visit = await readVisitCase(app);
  if (!visit) return null;
  const { repo } = app;
  const { device, shared, order } = visit;
  const symptom = shared?.payload.card.symptom ?? order.reportedSymptom;
  const pack = await repo.get('devicePacks', device.packId);
  if (!pack) return { visit, pack: null, target: null, symptom, errorCodes: [], library: [], outside: [], stops: [], checks: [], actions: [] };

  const target = docTarget(device, pack);
  const [entries, rules, approved] = await Promise.all([
    repo.list('docLibrary', { networkId: device.networkId }),
    repo.list('stopRules', { packId: pack.id }),
    // Firestore rules let a technician read approved actions only; an unfiltered query is refused as a whole.
    repo.list('fieldActions', { packId: pack.id, status: 'approved' }),
  ]);
  const library = docsForModel(entries, target);
  const outside = entries.filter((e) => e.source === 'web_search' && e.status === 'proposed'
    && e.models.some((m) => norm(m) === norm(target.model)));
  const errorCodes = codesIn(symptom, rules.flatMap((r) => r.when.errorCodes));
  const { hits } = evaluateStopRules(
    { packId: pack.id, packVersion: pack.version, symptom, errorCodes, severity: shared?.payload.card.severity ?? null },
    null, [{ packId: pack.id, packVersion: pack.version, rules }],
  );
  const chosen = shared?.decision?.fieldActionId ?? null;
  const actions = [...approved].sort((a, b) => Number(b.id === chosen) - Number(a.id === chosen));
  const checks = faultChecks(actions, symptomCodes(symptom), chosen);
  return { visit, pack, target, symptom, errorCodes, library, outside, stops: hits, checks, actions };
}

/** Link to a document page; only web addresses and same-origin paths are linked. */
export function pageHref(url: string, page: number | null): string | undefined {
  if (!/^(https?:\/\/|\/(?!\/))/i.test(url)) return undefined;
  return url.split('#')[0] + (page ? `#page=${page}` : '');
}

/** Hosted copy of a same-origin demo document, so the cloud model can read it through URL context. */
export const HOSTING_ORIGIN = 'https://hybrid-inspect-2026.web.app';
export const hostedUrl = (url: string) => (url.startsWith('/') ? HOSTING_ORIGIN + url : url);
