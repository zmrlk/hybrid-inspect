<script lang="ts">
  import { onMount } from 'svelte';
  import { useApp } from '../../../app/context.svelte';
  import { Badge, Banner, Button, Card, Icon } from '../../../ui';
  import { readSchedule, type ScheduledVisit } from './schedule';

  const app = useApp();
  const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
  const calendar = new Intl.DateTimeFormat('en-GB', { weekday: 'long', month: 'long', day: 'numeric' });
  const statusLabels = { planned: 'Planned', on_site: 'On site', cancelled: 'Cancelled', completed: 'Completed' };

  let day = $state(new Date());
  let online = $state(navigator.onLine);
  let visits = $state.raw<ScheduledVisit[] | null>(null);
  let failed = $state(false);
  let refreshed = $state<Date | null>(null);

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
    visits = null;
    failed = false;
    refreshed = null;
    if (!technicianId) return;
    readSchedule(repo, technicianId, date).then((rows) => {
      if (active) {
        visits = rows;
        refreshed = new Date();
      }
    }, () => { if (active) failed = true; });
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
      <Button size="touch" variant="primary" icon="plus" onclick={newCase}>New case</Button>
    {/if}
  </header>

  {#if !online}
    <Banner kind="offline" title="You're offline">You can still start a case on this device.</Banner>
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
      {:else if !visits}
        <p role="status">Loading visits…</p>
      {:else if !visits.length}
        <Card><div class="empty"><Icon name="today" /><h3>No visits scheduled today</h3></div></Card>
      {:else}
        <ol>
          {#each visits as row (row.visit.id)}
            <li>
              <div class="when"><time datetime={row.visit.plannedStart}>{clock.format(new Date(row.visit.plannedStart))}</time></div>
              <div class="details">
                <Badge tone={row.visit.status === 'completed' ? 'success' : 'neutral'}>{statusLabels[row.visit.status]}</Badge>
                <h3>{row.model ?? 'Device details unavailable'}</h3>
                <p>{row.symptom ?? 'Work order details unavailable'}</p>
                <div class="actions">
                  <Button size="touch" onclick={() => openVisit(row)}>Open visit</Button>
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
      {/if}
    </section>

    <aside aria-labelledby="sync-title">
      <div class="section-heading"><h2 id="sync-title">Sync status</h2></div>
      <Card>
        <div class="queue"><Icon name="send" size={20} /><div>
          {#if app.pendingCaseCount === null}
            <p>Pending case count unavailable</p>
          {:else}
            <strong>{app.pendingCaseCount}</strong>
            <p>{app.pendingCaseCount === 1 ? 'case' : 'cases'} waiting to send</p>
          {/if}
        </div></div>
        <dl>
          <dt>Last schedule refresh</dt><dd>{refreshed ? clock.format(refreshed) : 'Unavailable'}</dd>
          <dt>Last network sync</dt><dd>{app.repo.demoId === 'local' ? 'Local demo' : 'Unconfirmed'}</dd>
        </dl>
        <Button size="touch" variant="link" icon="refresh" onclick={refresh}>Refresh schedule</Button>
      </Card>
    </aside>
  </div>
</div>

<style>
  .today { display: grid; gap: var(--rb-s-5); color: var(--rb-ink); font: var(--rb-t-body); }
  header, .section-heading, .actions, .maps, .queue, .empty { display: flex; align-items: center; gap: var(--rb-s-3); }
  header, .section-heading { justify-content: space-between; }
  header { border-bottom: 1px solid var(--rb-line); padding-bottom: var(--rb-s-5); }
  h1, h2, h3, p, ol, dl, dd { margin: 0; }
  h1 { font: var(--rb-t-display); } h2, h3 { font: var(--rb-t-lead); }
  header p, .section-heading span, dt { font: var(--rb-t-caption); color: var(--rb-ink-muted); }
  .columns { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: var(--rb-s-7); }
  .section-heading { margin-bottom: var(--rb-s-3); }
  .empty { min-height: var(--rb-hit); }
  ol { list-style: none; padding: 0; }
  li { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: var(--rb-s-4); padding: var(--rb-s-5) 0; border-top: 1px solid var(--rb-line); }
  time { font: var(--rb-t-title); font-variant-numeric: tabular-nums; }
  .details { display: grid; justify-items: start; align-content: start; gap: var(--rb-s-2); overflow-wrap: anywhere; }
  p { color: var(--rb-ink-muted); }
  .actions { flex-wrap: wrap; }
  .maps { min-height: var(--rb-hit); color: var(--rb-ink); font: var(--rb-t-body); }
  .maps:active { color: var(--rb-ink-muted); }
  .maps:focus-visible { outline: 2px solid var(--rb-focus); }
  .queue { align-items: baseline; } strong { font: var(--rb-t-title); }
  dl { display: grid; grid-template-columns: 1fr auto; align-items: baseline; gap: var(--rb-s-2); margin: var(--rb-s-4) 0 0; padding-top: var(--rb-s-4); border-top: 1px solid var(--rb-line); }
  dd { text-align: right; font-variant-numeric: tabular-nums; }
  @media (max-width: 760px) { .columns { grid-template-columns: minmax(0, 1fr); gap: var(--rb-s-5); } }
  @media (prefers-reduced-motion: reduce) { .maps { transition: none; } }
</style>
