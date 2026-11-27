<script lang="ts">
  import { onMount } from 'svelte';
  import type { Repository } from '../../../data/repository';
  import { useApp } from '../../../app/context.svelte';
  import { Badge, Banner, Button, Card, Icon } from '../../../ui';
  import { readSchedule, type ScheduledVisit } from './schedule';

  const app = useApp();
  const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
  const calendar = new Intl.DateTimeFormat('en-GB', { weekday: 'long', month: 'long', day: 'numeric' });
  const statusLabels = { planned: 'Planned', on_site: 'On site', cancelled: 'Cancelled', completed: 'Completed' };

  let day = $state(new Date());
  let online = $state(navigator.onLine);
  let snapshot = $state.raw<{
    repo: Repository; technician: string; day: string; visits: ScheduledVisit[]; readAt: Date;
  } | null>(null);
  let failed = $state(false);
  const schedule = $derived(snapshot?.repo === app.repo && snapshot.technician === app.technicianId
    && snapshot.day === day.toDateString() ? snapshot : null);
  const visits = $derived(schedule?.visits);
  const nextVisit = $derived(visits?.find((row) => row.visit.status === 'on_site')
    ?? visits?.find((row) => row.visit.status === 'planned'));
  const syncedAt = $derived('lastConfirmedSync' in app && typeof app.lastConfirmedSync === 'string'
    ? new Date(app.lastConfirmedSync) : null);

  function refresh() {
    day = new Date();
  }

  onMount(() => {
    let rollover: ReturnType<typeof setTimeout>;
    function scheduleMidnight() {
      const midnight = new Date();
      midnight.setHours(24, 0, 0, 0);
      rollover = setTimeout(() => { refresh(); scheduleMidnight(); }, midnight.getTime() - Date.now());
    }
    scheduleMidnight();
    return () => clearTimeout(rollover);
  });

  function connectionChanged() {
    online = navigator.onLine;
    if (online) refresh();
  }

  $effect(() => {
    const { repo, technicianId } = app;
    const date = day;
    let active = true;
    failed = false;
    if (!technicianId) return;
    readSchedule(repo, technicianId, date).then((rows) => {
      if (active) {
        snapshot = { repo, technician: technicianId, day: date.toDateString(), visits: rows, readAt: new Date() };
      }
    }, () => {
      if (active) {
        snapshot = null;
        failed = true;
      }
    });
    return () => { active = false; };
  });

  function openVisit({ visit }: ScheduledVisit) {
    app.openCase(visit.caseIds.at(-1) ?? visit.id);
    location.hash = '/tech/case';
  }

  function newCase() {
    app.openCase(crypto.randomUUID());
    location.hash = '/tech/capture';
  }
</script>

<svelte:window onoffline={connectionChanged} ononline={connectionChanged} onfocus={refresh} />
<div class="today">
  <header>
    <div><p>{calendar.format(day)}</p><h1>Today</h1></div>
    {#if app.session.can('case.capture')}
      <Button size="touch" variant={nextVisit ? 'secondary' : 'primary'} icon="plus" onclick={newCase}>New case</Button>
    {/if}
  </header>

  {#if !online}
    <Banner kind="offline" title="You're offline">You can still start a case on this device.</Banner>
  {/if}

  {#if app.pendingCaseCount === null}
    <Banner kind="attention" title="Pending case count unavailable" />
  {/if}

  <div class="columns">
    <section aria-labelledby="schedule-title">
      <div class="section-heading"><h2 id="schedule-title">Visit schedule</h2>
        {#if visits}<span>{visits.length} {visits.length === 1 ? 'visit' : 'visits'}</span>{/if}
      </div>
      {#if !app.technicianId}
        <Banner kind="attention" title="No technician assigned" />
      {:else if failed}
        <Banner kind="attention" title="Couldn’t load your visits">
          {#snippet action()}<Button size="touch" onclick={refresh}>Retry</Button>{/snippet}
        </Banner>
      {/if}
      {#if visits?.length}
        <ol>
          {#each visits as row (row.visit.id)}
            <li class:featured={row === nextVisit}>
              <div class="visit-time">
                {#if row === nextVisit}<span>{row.visit.status === 'on_site' ? 'Current visit' : 'Next visit'}</span>{/if}
                <time datetime={row.visit.plannedStart}>{clock.format(new Date(row.visit.plannedStart))}</time>
              </div>
              <div class="visit-status"><Badge tone={row.visit.status === 'completed' ? 'success' : 'neutral'}>{statusLabels[row.visit.status]}</Badge></div>
              <div class="details">
                <h3>{row.model ?? 'Device details unavailable'}</h3>
                <p>{row.symptom ?? 'Work order details unavailable'}</p>
                <div class="actions">
                  <Button size="touch" variant={row === nextVisit ? 'primary' : 'secondary'} onclick={() => openVisit(row)}>Open visit</Button>
                  {#if row.address}
                    <a class="maps" href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(row.address)}
                      target="_blank" rel="noopener noreferrer" aria-label={'Open in Maps: ' + row.address}>
                      <Icon name="pin" size={16} /><span>{row.address}</span>
                    </a>
                  {/if}
                </div>
              </div>
            </li>
          {/each}
        </ol>
      {:else if visits && !failed}
        <Card><div class="empty"><Icon name="today" /><h3>No visits scheduled today</h3></div></Card>
      {:else if app.technicianId && !failed}
        <div class="loading" role="status"><Icon name="clock" size={20} />Loading visits…</div>
      {/if}
    </section>

    <aside aria-labelledby="sync-title">
      <div class="section-heading"><h2 id="sync-title">Sync status</h2></div>
      <Card>
        {#if app.pendingCaseCount !== null}
          <div class="queue"><Icon name="send" size={20} /><div>
            <strong>{app.pendingCaseCount}</strong>
            <p>{app.pendingCaseCount === 1 ? 'case' : 'cases'} waiting to send</p>
          </div></div>
        {/if}
        <dl>
          <dt>Last schedule refresh</dt><dd>{schedule ? clock.format(schedule.readAt) : 'Unavailable'}</dd>
          <dt>{app.repo.demoId === 'local' ? 'Last local sync' : 'Last network sync'}</dt>
          <dd>{syncedAt ? syncedAt.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Unconfirmed'}</dd>
        </dl>
        <Button size="touch" variant="link" icon="refresh" onclick={refresh}>Refresh schedule</Button>
      </Card>
    </aside>
  </div>
</div>

<style>
  .today { display: grid; gap: var(--rb-s-5); color: var(--rb-ink); font: var(--rb-t-body); }
  header, .section-heading, .actions, .maps, .queue, .empty, .loading { display: flex; align-items: center; gap: var(--rb-s-3); }
  header, .section-heading { justify-content: space-between; }
  header { border-bottom: 1px solid var(--rb-line); padding-bottom: var(--rb-s-5); }
  h1, h2, h3, p, ol, dl, dd { margin: 0; }
  h1 { font: var(--rb-t-display); } h2, h3 { font: var(--rb-t-lead); }
  header p, .section-heading span, dt { font: var(--rb-t-caption); color: var(--rb-ink-muted); }
  .columns { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: var(--rb-s-7); }
  .section-heading { margin-bottom: var(--rb-s-3); }
  .empty { min-height: var(--rb-hit); }
  ol { list-style: none; padding: 0; }
  li { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: var(--rb-s-1) var(--rb-s-4); padding: var(--rb-s-5) 0; border-top: 1px solid var(--rb-line); }
  .visit-time { grid-row: span 2; display: grid; align-content: start; gap: var(--rb-s-1); }
  .visit-time span { color: var(--rb-ink-muted); font: var(--rb-t-caption); }
  .featured { grid-template-columns: minmax(0, 1fr) auto; gap: var(--rb-s-3); background: var(--rb-surface); border: 0; border-radius: var(--rb-r-md); padding: var(--rb-s-5); margin-bottom: var(--rb-s-4); }
  .featured .visit-time { grid-row: auto; }
  .featured .visit-status { align-self: center; }
  .featured .details { grid-column: 1 / -1; }
  .featured h3 { font: var(--rb-t-title); }
  time { font: var(--rb-t-title); font-variant-numeric: tabular-nums; }
  .details { display: grid; justify-items: start; align-content: start; gap: var(--rb-s-2); overflow-wrap: anywhere; }
  p { color: var(--rb-ink-muted); }
  .actions { flex-wrap: wrap; }
  .maps { min-height: var(--rb-hit); color: var(--rb-ink); font: var(--rb-t-body); }
  .maps:active { color: var(--rb-ink-muted); }
  .maps:focus-visible { outline: 2px solid var(--rb-focus); }
  .queue { align-items: baseline; } strong { font: var(--rb-t-title); }
  dl { display: grid; grid-template-columns: 1fr auto; align-items: baseline; gap: var(--rb-s-2); margin: var(--rb-s-4) 0 0; padding-top: var(--rb-s-4); border-top: 1px solid var(--rb-line); }
  dl:first-child { margin-top: 0; padding-top: 0; border: 0; }
  dd { text-align: right; font-variant-numeric: tabular-nums; }
  @media (max-width: 760px) { .columns { grid-template-columns: minmax(0, 1fr); gap: var(--rb-s-5); } }
  @media (prefers-reduced-motion: reduce) { .maps { transition: none; } }
</style>
