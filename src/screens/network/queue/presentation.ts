import type { Company, SharedCase, Technician, Visit, WarrantyClaim } from '../../../domain';
import type { QueueTriage } from '../../../ai/queue-triage/triage';
import { prototypeQueueEntry } from '../../../data/memory/seed/prototype';
import { sourceLabel } from '../../../lib/components/aiSource';
import { queueRow, type QueueFilter } from './queue';

export const savedViews = ['Needs decision', 'STOP', 'Missing evidence', 'Fixed', 'All'] as const;
export const extraViews = ['Urgent', 'Complete', 'Suggested unjustified'] as const;
type View = (typeof savedViews)[number] | QueueFilter;

const thumbnails: Record<string, string> = {
  'C-2291': '/demo/images/case-10.png',
  'C-2290': '/demo/images/case-05.png',
  'C-2288': '/demo/espresso/images/leak.png',
  'C-2284': '/demo/heat-pump/images/hp-01.png',
};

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
  const model = c.payload.card.equipment?.trim() || c.payload.device.model?.trim() || 'Unidentified device';
  const number = /^C-\d+$/i.test(c.id) ? c.id : undefined;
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
    image: fixture && number ? thumbnails[number] : undefined,
    summary: triage?.summary || fixture?.reason || c.payload.card.symptom?.trim() || 'No symptom recorded.',
  };
}

export type PresentedCase = ReturnType<typeof presentCase>;

const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const magnitude = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });

function size(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  if (bytes < 1_000_000) return `${magnitude.format(bytes / 1000)} KB`;
  return `${magnitude.format(bytes / 1_000_000)} MB`;
}

export function caseEvents(row: PresentedCase) {
  const { c, technician } = row;
  const decision = c.decision;
  const events = [{
    id: 'export', initials: technician?.split(/\s+/).slice(0, 2).map(word => word[0]).join('') || 'T',
    title: technician ? `${technician} sent ${c.privacyStats.masksApplied > 0 ? 'masked' : 'approved'} export` : 'Approved export',
    detail: `${size(c.privacyStats.bytesSent)} received · ${size(c.privacyStats.bytesKeptOnDevice)} on device`,
    time: c.payload.approvedAt, emphasis: false,
  }];
  if (decision) {
    const page = decision.warranty.pdfPage;
    const verdict = { COVERED: 'Covered', NOT_COVERED: 'Not covered', NEEDS_REVIEW: 'Needs review',
      INSUFFICIENT_EVIDENCE: 'Missing evidence' }[decision.warranty.status];
    events.push({
      id: 'decision', initials: decision.origin === 'on_device' || decision.origin === 'in_cloud' ? 'AI' : 'D',
      title: [row.initialEvidence && `${row.initialEvidence} evidence`, verdict, page && `p. ${page}`].filter(Boolean).join(' · '),
      detail: sourceLabel(decision.origin), time: decision.decidedAt, emphasis: true,
    });
  }
  return events.sort((a, b) => Date.parse(b.time) - Date.parse(a.time)).map(event => ({
    ...event, time: clock.format(new Date(event.time)),
  }));
}
