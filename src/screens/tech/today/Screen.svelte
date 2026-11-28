<script lang="ts">
  import { onMount } from 'svelte';
  import { useApp } from '../../../app/context.svelte';
  import { Badge, Banner, Button, Card, CaseCard, EmptyState, SearchHeader, Sheet, VisitRow } from '../../../ui';
  import { caseHref, dayBrief, photoRequest, visitView } from './presentation';
  import { createToday } from './today.svelte';

  const app = useApp();
  const today = createToday(app);
  let details = $state(false);
  let initials = $state('');
  const visits = $derived(today.visits?.map(visitView) ?? []);
  const current = $derived(visits.find((v) => v.row === today.nextVisit));
  const retake = $derived(photoRequest(visits, today.online));
  const brief = $derived(dayBrief(visits, retake));
  const summary = $derived.by(() => {
    const count = today.visits ? visits.length + (visits.length === 1 ? ' visit' : ' visits') : '';
    const pending = today.pendingCount;
    if (!today.online) return pending === null ? 'Offline' : 'Offline · ' + pending + ' waiting';
    const status = pending ? pending + ' waiting' : today.confirmedSync && pending === 0 ? 'Synced' : '';
    return [count, status].filter(Boolean).join(' · ') || 'Sync status';
  });

  $effect(today.load);
  onMount(today.watchDay);
  $effect(() => {
    const { repo, technicianId } = app;
    let active = true;
    initials = '';
    if (technicianId) {
      repo.get('technicians', technicianId).catch(() => null).then((tech) => {
        if (active && tech) initials = tech.displayName.trim().split(/\s+/).slice(0, 2).map((name) => name[0]).join('').toUpperCase();
      });
    }
    return () => { active = false; };
  });

  // Keep the current local repository alive while changing the case in the URL.
  function followCase(event: MouseEvent) {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (!(link instanceof HTMLAnchorElement) || !link.closest('[data-today-cases]')) return;
    const url = new URL(link.href);
    const visit = visits.find((v) => v.caseId === url.searchParams.get('case'));
    if (url.origin !== location.origin || !visit || !url.hash.startsWith('#/tech/')) return;
    event.preventDefault();
    today.openVisit(visit.row, url.hash.slice(1));
  }
</script>

<svelte:window onclick={followCase} onoffline={today.connectionChanged} ononline={today.connectionChanged} onfocus={today.refresh} />

<div class="today">
  <SearchHeader searchHref="#/tech/customers" profileHref="#/tech/profile" {initials} />
  <header class="heading">
    <h1>Today</h1>
    <button class="summary" onclick={() => details = true} aria-haspopup="dialog" aria-label={'Sync status: ' + summary}>{summary}</button>
  </header>
  {#if today.pendingCount === null}
    <Banner kind="attention" title="Pending case count unavailable" />
  {/if}
  {#if !today.technicianId}
    <EmptyState title="No technician assigned" />
  {:else if today.failed}
    <Banner kind="attention" title="Couldn’t load your visits">
      {#snippet action()}<Button variant="link" size="touch" onclick={today.refresh}>Retry</Button>{/snippet}
    </Banner>
  {:else if !today.visits}
    <p role="status">Loading visits…</p>
  {:else if !visits.length}
    <EmptyState title="No visits scheduled today" />
  {:else}
    <div class="schedule" data-today-cases>
      {#if retake && today.canCapture}
        <Card padding="none" label={retake.caseId + ' · Missing photo'}>
          <div class="retake attention">
            <span>{retake.caseId} · Missing photo</span>
            <Button variant="link" size="touch" href={caseHref(retake.row, 'capture')}>Retake →</Button>
          </div>
        </Card>
      {/if}
      {#if current}
        <CaseCard caseId={current.caseId} time={current.time} model={current.row.sharedCase?.payload.card.equipment || current.title}
          serial={current.row.serialMismatch ? 'S/N MISMATCH' : current.serial ?? 'Serial unreadable'}
          symptom={current.symptom} steps={current.steps}
          tone={current.cardTone} next={current.next} href={current.resume} />
      {/if}
      {#if brief}
        <Card label="Day brief">
          <div class="brief-heading"><span>Day brief</span>{#if brief.origin}<Badge origin={brief.origin} />{/if}</div>
          <p>{brief.text}</p>
        </Card>
      {/if}
      <ol class="visits" aria-label="Visit schedule">
        {#each visits as v (v.row.visit.id)}
          <li><VisitRow time={v.time} tone={v.tone} title={v.title} status={v.status} serial={v.serial} image={v.image} href={v.href} /></li>
        {/each}
      </ol>
    </div>
  {/if}
</div>

<Sheet bind:open={details} title="Visit schedule">
  <dl class="sync">
    <dt>Last schedule refresh</dt><dd>{today.lastRefresh}</dd>
    <dt>{today.syncLabel}</dt><dd>{today.lastSync}</dd>
    <dt>Cases waiting to send</dt><dd>{today.pendingCount ?? 'Unavailable'}</dd>
  </dl>
  {#each visits as v (v.row.visit.id)}
    <div class="stop">
      <strong>{v.time} · {v.title}</strong>
      {#if v.row.symptom}<p>{v.row.symptom}</p>{/if}
      {#if v.row.address}
        <a class="map" href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(v.row.address)}
          target="_blank" rel="noopener noreferrer" aria-label={'Open in Maps: ' + v.row.address}>{v.row.address}</a>
      {/if}
    </div>
  {/each}
  {#snippet footer()}<Button size="touch" icon="refresh" onclick={today.refresh}>Refresh schedule</Button>{/snippet}
</Sheet>

<style>
  .today, .schedule { display: grid; align-content: start; min-width: 0; gap: var(--rb-s-3); }
  .today { max-width: 64ch; margin-inline: auto; }
  .heading, .brief-heading { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-2); }
  h1 { font: var(--rb-t-display); }
  .summary, .brief-heading { font: var(--rb-t-caption); color: var(--rb-ink-muted); }
  .summary { min-height: var(--rb-hit); min-width: var(--rb-hit); border: 0; padding: 0; background: transparent; text-transform: uppercase; cursor: pointer; }
  .retake { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-2); padding: var(--rb-s-1) var(--rb-s-4) var(--rb-s-1) var(--rb-s-5); font: var(--rb-t-caption); }
  .retake.attention { background: var(--rb-warn-bg); color: var(--rb-warn); box-shadow: inset var(--rb-s-1) 0 0 var(--rb-warn); border-radius: var(--rb-r-lg); }
  .brief-heading { margin-bottom: var(--rb-s-2); }
  .visits { list-style: none; margin: 0; padding: 0; background: var(--rb-surface); border-radius: var(--rb-r-lg); overflow: clip; }
  .visits > li + li { border-top: 1px solid var(--rb-line); }
  .sync { display: grid; grid-template-columns: 1fr auto; gap: var(--rb-s-2); margin: 0; }
  dd { margin: 0; font-variant-numeric: tabular-nums; }
  .stop { display: grid; gap: var(--rb-s-1); overflow-wrap: anywhere; }
  .map { display: inline-flex; align-items: center; min-height: var(--rb-hit); color: var(--rb-ink); }
  .summary:active, .map:active { background: var(--rb-surface-strong); }
  .summary:focus-visible, .map:focus-visible { outline: 2px solid var(--rb-focus); }
  @media (prefers-reduced-motion: reduce) { .summary, .map { transition: none; } }
</style>
