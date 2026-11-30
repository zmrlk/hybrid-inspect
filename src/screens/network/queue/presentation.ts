import { caseCode } from '../../../lib/format/caseCode';
import { strings as s } from './strings';
import type { Company, SharedCase, Technician, Visit, WarrantyClaim } from '../../../domain';
import type { QueueTriage } from '../../../ai/queue-triage/triage';
import { prototypeQueueEntry } from '../../../data/memory/seed/prototype';
import { sourceLabel } from '../../../lib/components/aiSource';
import { locale, t } from '../../../lib/i18n/index.svelte';
import { queueRow, type QueueFilter } from './queue';

export const savedViews = ['Needs decision', 'STOP', 'Missing evidence', 'Fixed', 'All'] as const;
export const extraViews = ['Urgent', 'Complete', 'Suggested unjustified'] as const;
type View = (typeof savedViews)[number] | QueueFilter;

const claimLabels = {
  draft: 'Draft', submitted: 'Submitted', needs_info: 'Returned',
  accepted: 'Accepted', rejected: 'Rejected', unjustified: 'Unjustified',
} as const;

/** Adds display fields to an approved case; fixture metadata expires when the underlying record changes. */
export function presentCase(
  c: SharedCase,
  claim: WarrantyClaim | undefined,
  triage: QueueTriage | undefined,
  technician: Technician | undefined,
  company: Company | undefined,
  visit: Visit | undefined,
) {
  const row = queueRow(c, claim, triage);
  const fixture = prototypeQueueEntry(c, claim);
  const fixed = fixture ? fixture.badge === 'Fixed' : visit?.status === 'completed' && visit.outcome === 'fixed';
  const incomplete = row.completeness === 'Incomplete';
  const flags: View[] = [...row.categories, 'All'];
  if (row.stop) flags.push('STOP');
  if (fixed) flags.push('Fixed');
  if (incomplete) flags.push('Missing evidence');
  const pendingClaim = claim?.status === 'submitted' || claim?.status === 'needs_info';
  const needsDecision = fixture ? row.stop || incomplete : pendingClaim || (!claim && !fixed);
  if (needsDecision) flags.push('Needs decision');
  const serial = c.payload.device.serialNumber?.trim() || c.payload.card.serialNumber?.trim();
  const model = c.payload.card.equipment?.trim() || c.payload.device.model?.trim() || s.unknownDevice;
  const number = !c.visitId ? caseCode(c) : /^C-\d+$/i.test(c.id) ? c.id : undefined;
  const evidence = Object.values(claim?.evidence ?? {});
  const count = evidence.length ? `${evidence.filter(item => item.present).length}/${evidence.length}` : undefined;
  const state = fixture?.state ?? (claim ? claimLabels[claim.status] : row.completeness);
  const priority = triage?.urgency === 'normal' ? 'Normal priority' : triage ? 'Priority unassessed' : 'Checking priority…';
  let badge: string = fixture?.badge ?? (incomplete ? 'Missing evidence' : fixed ? 'Fixed' : priority);
  if (row.stop) badge = fixture?.badge.startsWith('STOP') ? fixture.badge : 'STOP';
  else if (row.urgent) badge = 'Urgent';
  return {
    ...row, flags, id: c.id, number, serial, model, state, badge, fixed,
    adjudicate: Boolean(claim && (fixture || claim.status === 'submitted')),
    count: fixture?.evidence ?? count, initialEvidence: fixture?.evidence, slaHours: fixture?.slaHours,
    technician: technician?.displayName, partner: fixture?.partner ?? company?.name,
    summary: triage?.summary || fixture?.reason || c.payload.card.symptom?.trim() || s.noSymptom,
  };
}

export type PresentedCase = ReturnType<typeof presentCase>;

const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });

function size(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  const magnitude = new Intl.NumberFormat(locale(), { maximumFractionDigits: 2 });
  if (bytes < 1_000_000) return `${magnitude.format(bytes / 1000)} KB`;
  return `${magnitude.format(bytes / 1_000_000)} MB`;
}

export function caseEvents(row: PresentedCase) {
  const { c, technician } = row;
  const decision = c.decision;
  const events = [{
    id: 'export', initials: technician?.split(/\s+/).slice(0, 2).map(word => word[0]).join('') || 'T',
    title: technician ? s.sentExport(technician, c.privacyStats.masksApplied > 0) : s.approvedExport,
    detail: s.transfer(size(c.privacyStats.bytesSent), size(c.privacyStats.bytesKeptOnDevice)),
    time: c.payload.approvedAt, emphasis: false,
  }];
  if (decision) {
    const page = decision.warranty.pdfPage;
    const verdict = { COVERED: s.covered, NOT_COVERED: s.notCovered, NEEDS_REVIEW: s.needsReview,
      INSUFFICIENT_EVIDENCE: s.missingEvidence }[decision.warranty.status];
    events.push({
      id: 'decision', initials: decision.origin === 'on_device' || decision.origin === 'in_cloud' ? 'AI' : 'D',
      title: [row.initialEvidence && s.evidence(row.initialEvidence), verdict, page && t('ui.citation.page', page)].filter(Boolean).join(' · '),
      detail: sourceLabel(decision.origin), time: decision.decidedAt, emphasis: true,
    });
  }
  return events.sort((a, b) => Date.parse(b.time) - Date.parse(a.time)).map(event => ({
    ...event, time: clock.format(new Date(event.time)),
  }));
}
