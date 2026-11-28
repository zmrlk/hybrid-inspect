import type { SharedCase } from '../../../domain';
import { sourceLabel } from '../../../lib/components/aiSource';

const DECISION_LABELS: Record<NonNullable<SharedCase['decision']>['kind'], string> = {
  fix_on_site: 'Fix on site', file_warranty_claim: 'Warranty claim', escalate: 'Escalate',
  collect_evidence: 'Collect evidence', stop: 'STOP',
};
const WARRANTY_LABELS = { COVERED: 'Covered', NOT_COVERED: 'Not covered', NEEDS_REVIEW: 'Needs review', INSUFFICIENT_EVIDENCE: 'Missing evidence' } as const;
const FINDING_LABELS = { face: 'face', name_badge: 'name badge', id_document: 'ID document', phone_number: 'phone number', email: 'e-mail', address: 'address', other: 'other data' } as const;

export function formatBytes(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

export function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join('') || '?';
}

/** First and last 8 hex digits, enough to match the hash against the technician's export. */
export function shortHash(hash: string): string {
  return `${hash.slice(0, 8)}…${hash.slice(-8)}`;
}

export function outcome(c: SharedCase): { label: string; tone: 'success' | 'attention' | 'danger' } | null {
  if (!c.decision) return null;
  const { kind, warranty } = c.decision;
  const tone = kind === 'stop' ? 'danger' : kind === 'fix_on_site' ? 'success' : 'attention';
  return { label: `${DECISION_LABELS[kind]} · ${WARRANTY_LABELS[warranty.status]}`, tone };
}

/** What crossed to the network, read from the shared case itself: photo, filled card fields, site fields. */
export function received(c: SharedCase): string {
  const fields = Object.values(c.payload.card).filter(v => v !== null && v !== '').length;
  const site = c.payload.site;
  const siteFields = site && ['address', site.contactName && 'contact name', site.contactPhone && 'phone', site.accessNotes && 'access notes']
    .filter(Boolean).join(', ');
  return [
    c.payload.imageStored ? `Masked JPEG (${c.payload.maskCount} ${c.payload.maskCount === 1 ? 'mask' : 'masks'})` : null,
    `${fields}-field card`,
    siteFields ? `site ${siteFields}` : null,
  ].filter(Boolean).join(' + ');
}

/** The raw photo and the kinds of personal data found in it; the values never reach the network. */
export function keptOnPhone(c: SharedCase): string {
  const kinds = Object.entries(c.privacyStats.findingsByKind)
    .filter(([, n]) => (n ?? 0) > 0)
    .map(([kind]) => FINDING_LABELS[kind as keyof typeof FINDING_LABELS]);
  if (c.privacyStats.bytesKeptOnDevice === 0) return 'Nothing';
  return kinds.length ? `Raw photo with ${kinds.join(', ')}` : 'Raw photo';
}

export function timeline(c: SharedCase, technician: string | null, procedure: string | null = null) {
  const events = [{
    id: 'approved', initials: technician ? initials(technician) : 'T', time: clock(c.payload.approvedAt),
    at: c.payload.approvedAt,
    title: `Masked export approved (${formatBytes(c.privacyStats.bytesSent)})`,
    detail: `${c.privacyStats.masksApplied} masks applied · ${formatBytes(c.privacyStats.bytesKeptOnDevice)} kept on device`,
  }];
  const d = c.decision;
  if (d) {
    const pages = d.docAnswer.citations.filter(x => x.pdfPage).map(x => `p. ${x.pdfPage}`);
    events.push({
      id: 'decision', initials: 'AI', time: clock(d.decidedAt), at: d.decidedAt, title: procedure ? `Diagnosis · ${procedure}` : d.summary,
      detail: [sourceLabel(d.origin), pages.length ? `Cited ${pages.join(', ')}` : '', WARRANTY_LABELS[d.warranty.status]].filter(Boolean).join(' · '),
    });
  }
  return events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .map(({ at: _at, ...e }) => ({ ...e, emphasis: e.id === 'decision' }));
}
