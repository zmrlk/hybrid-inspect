import type { Repository } from '../../../data/repository';
import type { SharedCase } from '../../../domain';
import { partsFitModel } from '../../../ai/decision/catalogue';
import { eligibilityGaps } from '../../../domain/permissions';
import { matchPack } from '../../../domain/packs/match';
import { docsForModel } from '../../../domain/docs/library';
import { symptomCodes } from '../../tech/docs/docs';
import { cardStopInput, codesIn } from '../../../rules/cardStop';
import { evaluateStopRules } from '../../../rules/stop';
import { packEvidence } from '../../tech/docs/evidence';
import { loadPageTexts } from '../../../ai/ask-manual/answer';
import { strings as s } from './strings';

function documentTitle(manufacturer: string, title: string) {
  return title.toLowerCase().includes(manufacturer.toLowerCase()) ? title : manufacturer + ' ' + title;
}

/** Replies for a technician-originated case are rebuilt from current catalogue records before sending. */
export async function catalogReplies(repo: Repository, record: SharedCase) {
  const evidence = { id: 'evidence', title: s.collect, text: s.requestNameplate };
  const escalate = { id: 'escalate', title: s.escalate, text: s.escalate };
  const match = matchPack(await repo.list('devicePacks'), record.payload.device);
  if (match.status !== 'matched') return record.decision?.kind === 'stop' ? [{ id: 'stop', title: 'STOP', text: 'STOP' }] : [evidence, escalate];
  const { pack, model } = match;
  const verdict = evaluateStopRules(cardStopInput(pack, record.payload.card), null, undefined, record.decision?.stopRuleIds);
  const technician = await repo.get('technicians', record.technicianId);
  const entries = technician ? await repo.list('docLibrary', { networkId: technician.networkId }) : [];
  const library = technician ? docsForModel(entries.filter(entry => pack.docIds.includes(entry.id)), {
    networkId: technician.networkId, manufacturer: pack.manufacturer, model,
  }) : [];
  const sources = await packEvidence(library, loadPageTexts);
  if (verdict.hits.length) {
    const citations = verdict.hits.flatMap(hit => {
      const cite = sources.citation(hit.source);
      return cite ? [documentTitle(pack.manufacturer, cite.title) + ' · p. ' + cite.pdfPage + ' — ' + cite.quote] : [];
    });
    return [{ id: 'stop', title: 'STOP', text: ['STOP', verdict.nextStep, ...citations].join('\n') }];
  }
  if (verdict.unchecked || record.decision?.kind === 'stop' || record.decision?.kind === 'escalate') return [escalate];
  if (!technician) return [evidence, escalate];
  const [actions, stock] = await Promise.all([
    repo.list('fieldActions', { packId: pack.id, status: 'approved' }),
    repo.list('partStock', { networkId: technician.networkId }),
  ]);
  const day = new Date().toISOString().slice(0, 10);
  const verified = actions.flatMap(sources.verifyAction).filter(action => action.filterBy.manufacturer === pack.manufacturer && action.filterBy.family === pack.family);
  const codes = symptomCodes(record.payload.card.symptom ?? '');
  const relevant = verified.filter(action => action.title === record.payload.card.nextStep || codesIn(action.source.quote, codes).length);
  const candidates = relevant.length ? relevant : verified;
  const choices = candidates.flatMap(action => {
    if (!partsFitModel(action, stock, model) || action.voidsWarranty) return [];
    const refer = eligibilityGaps(technician, action, day).length > 0;
    const title = s.repairAction(action.title);
    const source = sources.citation(action.source, action.source.docId);
    if (!source) return [];
    return [{ id: action.id, title, text: [title, ...(refer ? [s.requiresAuthorization] : []), documentTitle(pack.manufacturer, source.title)].join('\n') + ' · p. ' + source.pdfPage + ' — ' + source.quote }];
  });
  const first = relevant[0]?.source;
  const reference = first && sources.citation(first, first.docId);
  const routing = [{ id: 'warranty', title: s.claim, text: s.requestWarranty }, escalate, evidence];
  if (!reference) return [...choices, ...routing];
  return [...choices, ...routing.map(choice => ({ ...choice,
    text: choice.text + '\n' + documentTitle(pack.manufacturer, reference.title) + ' · p. ' + reference.pdfPage + ' — ' + reference.quote,
  }))];
}
