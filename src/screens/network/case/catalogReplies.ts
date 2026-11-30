import type { Repository } from '../../../data/repository';
import type { SharedCase } from '../../../domain';
import { eligibilityGaps } from '../../../domain/permissions';
import { matchPack } from '../../../domain/packs/match';
import { docsForModel } from '../../../domain/docs/library';
import { symptomCodes } from '../../tech/docs/docs';
import { cardStopInput, codesIn } from '../../../rules/cardStop';
import { UnknownPackVersionError } from '../../../rules/stop';
import { caseGate } from '../../../ai/decision/caseGate';
import { documentEvidence } from '../../../ai/decision/evidence';
import { loadPageTexts } from '../../../ai/ask-manual/answer';
import { strings as s } from './strings';
import { citationLine } from './replyText';

function documentTitle(manufacturer: string, title: string) {
  return title.toLowerCase().includes(manufacturer.toLowerCase()) ? title : manufacturer + ' ' + title;
}

/** Replies for a technician-originated case are rebuilt from current catalogue records through the shared case gate. */
export async function catalogReplies(repo: Repository, record: SharedCase) {
  const evidence = { id: 'evidence', title: s.collect, text: s.requestNameplate };
  const escalate = { id: 'escalate', title: s.escalate, text: s.escalate };
  const match = matchPack(await repo.list('devicePacks'), record.payload.device);
  if (match.status !== 'matched') return record.decision?.kind === 'stop' ? [{ id: 'stop', title: 'STOP', text: 'STOP' }] : [evidence, escalate];
  const { pack, model } = match;
  const technician = await repo.get('technicians', record.technicianId);
  const target = technician ? { networkId: technician.networkId, manufacturer: pack.manufacturer, model } : null;
  const entries = target ? await repo.list('docLibrary', { networkId: target.networkId }) : [];
  const library = target ? docsForModel(entries.filter(entry => pack.docIds.includes(entry.id)), target) : [];
  const documents = await Promise.all(library.filter(entry => entry.source === 'library' && entry.status === 'verified')
    .map(async entry => ({ entry, pdf: null, pages: await loadPageTexts(entry).catch(() => null) })));
  const sources = documentEvidence(documents);
  const [approved, stock] = target ? await Promise.all([
    repo.list('fieldActions', { packId: pack.id, status: 'approved' }), repo.list('partStock', { networkId: target.networkId }),
  ]) : [[], []];
  let gate;
  try {
    gate = caseGate({
      observations: [cardStopInput(pack, record.payload.card)], retained: record.decision?.stopRuleIds,
      stopped: record.decision?.kind === 'stop' || record.decision?.kind === 'escalate',
      catalogue: target ? { actions: approved, pack, stock, library, documents } : undefined, target: target ?? undefined,
    });
  } catch (error) {
    if (!(error instanceof UnknownPackVersionError)) throw error;
    return [escalate];
  }
  const { verdict } = gate;
  if (verdict.hits.length) {
    const citations = verdict.hits.flatMap(hit => {
      const cite = sources.citation(hit.source);
      return cite ? [citationLine(documentTitle(pack.manufacturer, cite.title), cite.pdfPage, cite.quote)] : [];
    });
    return [{ id: 'stop', title: 'STOP', text: ['STOP', verdict.nextStep, ...citations].join('\n') }];
  }
  if (gate.repairBlocked || verdict.unchecked) return [escalate];
  if (!technician) return [evidence, escalate];
  const day = new Date().toISOString().slice(0, 10);
  const verified = gate.actions.flatMap(sources.verifyAction);
  const codes = symptomCodes(record.payload.card.symptom ?? '');
  const relevant = verified.filter(action => action.title === record.payload.card.nextStep || codesIn(action.source.quote, codes).length);
  const candidates = relevant.length ? relevant : verified;
  const choices = candidates.flatMap(action => {
    if (action.voidsWarranty) return [];
    const refer = eligibilityGaps(technician, action, day).length > 0;
    const title = s.repairAction(action.title);
    const source = sources.citation(action.source, action.source.docId);
    if (!source) return [];
    return [{ id: action.id, title, text: [title, ...(refer ? [s.requiresAuthorization] : []), citationLine(documentTitle(pack.manufacturer, source.title), source.pdfPage, source.quote)].join('\n') }];
  });
  const first = relevant[0]?.source;
  const reference = first && sources.citation(first, first.docId);
  const routing = [{ id: 'warranty', title: s.claim, text: s.requestWarranty }, escalate, evidence];
  if (!reference) return [...choices, ...routing];
  return [...choices, ...routing.map(choice => ({ ...choice,
    text: choice.text + '\n' + citationLine(documentTitle(pack.manufacturer, reference.title), reference.pdfPage, reference.quote),
  }))];
}
