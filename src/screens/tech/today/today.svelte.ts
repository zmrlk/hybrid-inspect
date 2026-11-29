import { useApp, type AppContext } from '../../../app/context.svelte';
import type { Repository } from '../../../data/repository';
import { readSchedule, type ScheduledVisit } from './schedule';
import { strings as s } from './strings';

const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const syncClock = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const visitTime = (iso: string) => clock.format(new Date(iso));
export const statusLabels = {
  get planned() { return s.planned; },
  get on_site() { return s.onSite; },
  get cancelled() { return s.cancelled; },
  get completed() { return s.completed; },
};

interface Schedule {
  repo: Repository;
  technician: string;
  day: string;
  visits: ScheduledVisit[];
  readAt: Date;
}

/** State and actions for the technician's local day, shared by the current view and its replacement. */
export function createToday(app: AppContext = useApp()) {
  let day = $state(new Date());
  let online = $state(navigator.onLine);
  let snapshot = $state.raw<Schedule | null>(null);
  let failed = $state(false);
  const schedule = $derived(snapshot?.repo === app.repo && snapshot.technician === app.technicianId
    && snapshot.day === day.toDateString() ? snapshot : null);
  const visits = $derived(schedule?.visits);
  const nextVisit = $derived(visits?.find((row) => row.visit.status === 'on_site')
    ?? visits?.find((row) => row.visit.status === 'planned'));

  function refresh() {
    day = new Date();
  }

  return {
    get visits() { return visits; },
    get nextVisit() { return nextVisit; },
    get failed() { return failed; },
    get online() { return online; },
    get technicianId() { return app.technicianId; },
    get confirmedSync() { return app.lastConfirmedSync; },
    get canCapture() { return app.session.can('case.capture'); },
    get pendingCount() { return app.pendingCaseCount; },
    get lastRefresh() { return schedule ? clock.format(schedule.readAt) : s.unavailable; },
    get lastSync() { return app.lastConfirmedSync ? syncClock.format(new Date(app.lastConfirmedSync)) : s.unconfirmed; },
    get syncLabel() { return app.repo.demoId === 'local' ? s.lastLocalSync : s.lastNetworkSync; },
    refresh,
    load() {
      const { repo, technicianId } = app;
      const date = day;
      let active = true;
      failed = false;
      if (!technicianId) return;
      readSchedule(repo, technicianId, date).then((rows) => {
        if (active) snapshot = { repo, technician: technicianId, day: date.toDateString(), visits: rows, readAt: new Date() };
      }, () => {
        if (active) {
          snapshot = null;
          failed = true;
        }
      });
      return () => { active = false; };
    },
    watchDay() {
      let timer: ReturnType<typeof setTimeout>;
      function scheduleMidnight() {
        const midnight = new Date();
        midnight.setHours(24, 0, 0, 0);
        timer = setTimeout(() => { refresh(); scheduleMidnight(); }, midnight.getTime() - Date.now());
      }
      scheduleMidnight();
      return () => clearTimeout(timer);
    },
    connectionChanged() {
      online = navigator.onLine;
      if (online) refresh();
    },
    openVisit({ visit }: ScheduledVisit, path = '/tech/case') {
      app.openCase(visit.caseIds.at(-1) ?? visit.id);
      location.hash = path;
    },
    newCase() {
      if (!app.session.can('case.capture')) return;
      app.openCase(crypto.randomUUID());
      location.hash = '/tech/capture';
    },
  };
}
