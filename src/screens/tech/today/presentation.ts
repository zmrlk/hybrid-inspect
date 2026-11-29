import type { ScheduledVisit } from './schedule';
import { t } from '../../../lib/i18n/index.svelte';
import { strings as s } from './strings';
import { statusLabels, visitTime } from './today.svelte';

const stages = [
  ['arrive', 'case'], ['capture', 'capture'], ['check', 'check'],
  ['leaves', 'approve'], ['decision', 'decision'], ['close', 'close'],
] as const;

const catalog = [
  ['AW-9', 'Tavmelby AW-9', '/demo/heat-pump/images/hp-01.png'],
  ['Duo 2', 'Brevaro Duo 2', '/demo/espresso/images/leak.png'],
  ['HX-850', 'Halvorn HX-850', '/demo/images/case-10.png'],
  ['HX-1200 Mk II', 'Halvorn HX-1200 Mk II', '/demo/images/case-05.png'],
] as const;

/** A case deep link retains the sandbox and can also open in a separate tab. */
export function caseHref(row: ScheduledVisit, screen = 'case') {
  const url = new URL(location.href);
  url.searchParams.set('case', row.visit.caseIds.at(-1) ?? row.visit.id);
  return url.pathname + url.search + '#/tech/' + screen;
}

function visitState(row: ScheduledVisit, needsPhoto: boolean) {
  const { visit, sharedCase } = row;
  if (sharedCase?.decision?.kind === 'stop') {
    return { current: 4, status: sharedCase.claimId ? s.stopClaimReady : 'STOP', tone: 'stop' } as const;
  }
  if (visit.status === 'completed') return {
    current: 5, status: visit.outcome === 'fixed' ? s.fixed : statusLabels.completed, tone: 'success',
  } as const;
  if (visit.status === 'cancelled') return { current: 0, status: statusLabels.cancelled, tone: 'neutral' } as const;
  if (needsPhoto || row.serial?.toLowerCase() === 'unreadable') return { current: 2, status: s.serialUnreadable, tone: 'attention', unreadable: true } as const;
  if (visit.status === 'on_site') {
    const current = sharedCase ? 3 : 1;
    return { current, status: s.inProgress(t(`case.step.${stages[current][0]}`)), tone: 'attention' } as const;
  }
  return { current: 0, status: s.scheduled, tone: 'neutral' } as const;
}

/** Only known catalog models have illustrations. An unknown model keeps its full device label. */
export function visitView(row: ScheduledVisit) {
  const { visit, sharedCase, serialMismatch } = row;
  const device = catalog.find(([model, title]) => row.model === model || row.model === title);
  const needsPhoto = sharedCase?.decision?.missingEvidence.includes('nameplate_photo') === true;
  const state = visitState(row, needsPhoto);
  const { current, status, tone } = state;
  const stopped = tone === 'stop';
  const next = stopped ? sharedCase?.decision?.summary : serialMismatch ? s.serialMismatch : sharedCase?.payload.card.nextStep;
  const resume = stopped ? 'decision' : serialMismatch || needsPhoto ? 'check' : stages[Math.min(current + 1, stages.length - 1)][1];
  return {
    row, title: device?.[1] ?? row.model ?? s.deviceUnavailable, image: device?.[2],
    status, tone, needsPhoto,
    caseId: visit.caseIds.at(-1) ?? visit.id,
    time: visitTime(visit.plannedStart),
    serial: 'unreadable' in state ? undefined : row.serial ?? undefined,
    symptom: sharedCase?.payload.card.symptom ?? row.symptom ?? undefined,
    cardTone: stopped ? 'stop' : serialMismatch ? 'attention' : 'success',
    next: next ?? s.continueCase,
    href: caseHref(row), resume: caseHref(row, resume),
    steps: stages.map(([step, screen], i) => ({
      label: t(`case.step.${step}`), state: i < current ? 'done' as const : i === current ? 'current' as const : 'todo' as const,
      href: caseHref(row, screen),
    })),
  } as const;
}

type VisitView = ReturnType<typeof visitView>;

/** Offline, surface outstanding photo requests while the technician is still at the site. */
export function photoRequest(visits: VisitView[], online: boolean) {
  return visits.find((v) => v.needsPhoto && (v.row.visit.status === 'on_site' || (!online && v.row.visit.status === 'planned')));
}

export function dayBrief(visits: VisitView[], request?: VisitView) {
  if (request) return {
    text: s.needsSerialPhoto(request.time, (request.row.model ?? request.title).replace(/ Mk II$/, '')),
    origin: request.row.sharedCase?.decision?.origin,
  };
  for (const { row, time } of visits) {
    if (row.visit.status !== 'planned') continue;
    const decision = row.sharedCase?.decision;
    const part = decision?.partsAvailability.find((line) => line.inVan > 0);
    if (part) return { text: s.partReady(part.name, part.partNumber, part.inVan, time), origin: decision?.origin };
  }
  return null;
}
