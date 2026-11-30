import { PAYLOAD_CARD_FIELDS } from '../../../lib/privacy/payload';
import { strings as s } from './strings';
import type { SharedCase } from '../../../domain';
import { sourceLabel } from '../../../lib/components/aiSource';
import { locale, t } from '../../../lib/i18n/index.svelte';

const DECISION_LABELS = () => ({
  fix_on_site: s.fixOnSite, file_warranty_claim: s.claim, escalate: s.escalate,
  collect_evidence: s.collect, stop: 'STOP',
});
const WARRANTY_LABELS = () => ({ COVERED: s.covered, NOT_COVERED: s.notCovered, NEEDS_REVIEW: s.needsReview, INSUFFICIENT_EVIDENCE: s.missing });
const FINDING_LABELS = () => ({ face: s.face, name_badge: s.badge, id_document: s.document, phone_number: s.phoneNumber, email: s.email, address: s.address, other: s.other });

export function formatBytes(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MB`;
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
  return { label: `${DECISION_LABELS()[kind]} · ${WARRANTY_LABELS()[warranty.status]}`, tone };
}

/** What crossed to the network, read from the shared case itself: photo, filled card fields, site fields. */
export function received(c: SharedCase): string {
  const fields = Object.values(c.payload.card).filter(v => v !== null && v !== '').length;
  const site = c.payload.site;
  const siteFields = site && [s.address, site.contactName && s.contactName, site.contactPhone && s.phone, site.accessNotes && s.accessNotes]
    .filter(Boolean).join(', ');
  return [
    c.payload.imageStored ? s.jpeg(c.payload.maskCount) : null,
    s.fields(fields, PAYLOAD_CARD_FIELDS.length),
    siteFields ? s.siteFields(siteFields) : null,
  ].filter(Boolean).join(' + ');
}

/** The raw photo and the kinds of personal data found in it; the values never reach the network. */
export function keptOnPhone(c: SharedCase): string {
  const kinds = Object.entries(c.privacyStats.findingsByKind)
    .filter(([, n]) => (n ?? 0) > 0)
    .map(([kind]) => FINDING_LABELS()[kind as keyof ReturnType<typeof FINDING_LABELS>]);
  if (c.privacyStats.bytesKeptOnDevice === 0) return s.nothing;
  return kinds.length ? s.rawWith(kinds.join(', ')) : s.raw;
}

export function timeline(c: SharedCase, technician: string | null, procedure: string | null = null) {
  const events = [{
    id: 'approved', initials: technician ? initials(technician) : 'T', time: clock(c.payload.approvedAt),
    at: c.payload.approvedAt,
    title: s.approvedSize(formatBytes(c.privacyStats.bytesSent)),
    detail: s.masksApplied(c.privacyStats.masksApplied, formatBytes(c.privacyStats.bytesKeptOnDevice)),
  }];
  const d = c.decision;
  if (d) {
    const pages = d.docAnswer.citations.filter(x => x.pdfPage).map(x => t('ui.citation.page', x.pdfPage!));
    events.push({
      id: 'decision', initials: 'AI', time: clock(d.decidedAt), at: d.decidedAt, title: procedure ? s.diagnosis(procedure) : d.summary,
      detail: [sourceLabel(d.origin), pages.length ? s.cited(pages.join(', ')) : '', WARRANTY_LABELS()[d.warranty.status]].filter(Boolean).join(' · '),
    });
  }
  return events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .map(({ at: _at, ...e }) => ({ ...e, emphasis: e.id === 'decision' }));
}
