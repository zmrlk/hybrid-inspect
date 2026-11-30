<script lang="ts">
  import { onMount } from 'svelte';
  import { useApp } from '../../../app/context.svelte';
  import { Badge, Banner, Button, Card, CaseCard, EmptyState, SearchHeader, Sheet, Text, VisitRow } from '../../../ui';
  import BackOffice from './BackOffice.svelte';
  import { caseHref, dayBrief, photoRequest, visitView } from './presentation';
  import { strings as s } from './strings';
  import { createToday } from './today.svelte';

  let mapsAddress = $state('');
  let mapsOpen = $state(false);
  function openMaps(address: string | null) {
    if (!address) return;
    mapsAddress = address;
    mapsOpen = true;
  }
  function sendToMaps() {
    mapsOpen = false;
    window.open('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(mapsAddress), '_blank', 'noopener,noreferrer');
  }

  const app = useApp();
  const today = createToday(app);
  let details = $state(false);
  let ownPlan = $state(false);
  let initials = $state('');
  const visits = $derived(today.visits?.map(visitView) ?? []);
  const current = $derived(visits.find((v) => v.row === today.nextVisit));
  const retake = $derived(photoRequest(visits, today.online));
  const brief = $derived(dayBrief(visits, retake));
  const summary = $derived.by(() => {
    const count = today.visits ? s.visits(visits.length) : '';
    const pending = today.pendingCount;
    if (!today.online) return pending === null ? s.offline : s.offlineWaiting(pending);
    const status = pending ? s.waiting(pending) : today.confirmedSync && pending === 0 ? s.synced : '';
    return [count, status].filter(Boolean).join(' · ') || s.syncStatus;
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
  <div class="pre"><SearchHeader searchHref="#/tech/customers" profileHref="#/tech/profile" {initials} /></div>
  <header class="heading pre">
    <Text as="h1" variant="display">{s.title}</Text>
    <Button variant="caption" size="touch" onclick={() => details = true} aria-haspopup="dialog" aria-label={s.syncStatusLabel(summary)}>{summary}</Button>
  </header>
  {#if today.pendingCount === null}
    <div class="pre"><Banner kind="attention" title={s.pendingUnavailable} /></div>
  {/if}
  {#if !today.technicianId}
    <EmptyState title={s.noTechnician} />
  {:else if today.failed}
    <Banner kind="attention" title={s.loadVisitsFailed}>
      {#snippet action()}<Button variant="link" size="touch" onclick={today.refresh}>{s.retry}</Button>{/snippet}
    </Banner>
  {:else if !today.visits}
    <p role="status">{s.loadingVisits}</p>
  {:else if !visits.length}
    <EmptyState title={s.noVisits} />
  {:else}
    <div class="schedule" data-today-cases>
      {#if retake && today.canCapture}
        <Card tone="attention" padding="none" label={s.missingPhoto(retake.caseId)}>
          <div class="retake">
            <Text variant="caption">{s.missingPhoto(retake.caseId)}</Text>
            <Button variant="link" size="touch" href={caseHref(retake.row, 'capture')}>{s.retake}</Button>
          </div>
        </Card>
      {/if}
      {#if current && !ownPlan}
        <CaseCard caseId={current.caseId} time={current.time} model={current.row.sharedCase?.payload.card.equipment || current.title}
          serial={current.row.serialMismatch ? s.serialMismatchShort : current.serial ?? s.serialUnreadable}
          symptom={current.symptom} steps={current.steps}
          tone={current.cardTone} next={current.next} href={current.resume} />
      {/if}
      {#if brief}
        <Card label={s.dayBrief}>
          <div class="brief-heading"><Text variant="caption" tone="muted">{s.dayBrief}</Text>{#if brief.origin}<Badge origin={brief.origin} />{/if}</div>
          <Text as="p" variant="body">{brief.text}</Text>
        </Card>
      {/if}
      <Card padding="none">
        <ol class="visits" aria-label={s.visitSchedule}>
          {#each visits as v (v.row.visit.id)}
            <li><VisitRow time={v.time} tone={v.tone} title={v.title} status={v.status} serial={v.serial} image={v.image} href={v.href} /></li>
          {/each}
        </ol>
      </Card>
    </div>
  {/if}
  <!-- With an own job today the technician's plan leads the screen; the network schedule follows. -->
  <div class="office" class:lead={ownPlan}><BackOffice networkVisits={visits.length} onmaps={openMaps} bind:hasPlan={ownPlan} /></div>
</div>

<Sheet bind:open={details} title={s.visitSchedule}>
  <dl class="sync">
    <dt>{s.lastRefresh}</dt><dd>{today.lastRefresh}</dd>
    <dt>{today.syncLabel}</dt><dd>{today.lastSync}</dd>
    <dt>{s.casesWaiting}</dt><dd>{today.pendingCount ?? s.unavailable}</dd>
  </dl>
  {#each visits as v (v.row.visit.id)}
    <div class="stop">
      <strong>{v.time} · {v.title}</strong>
      {#if v.row.symptom}<p>{v.row.symptom}</p>{/if}
      {#if v.row.address}
        <Button variant="link" size="touch" onclick={() => openMaps(v.row.address)} aria-label={s.openInMaps(v.row.address)}>{v.row.address}</Button>
      {/if}
    </div>
  {/each}
  {#snippet footer()}<Button size="touch" icon="refresh" onclick={today.refresh}>{s.refresh}</Button>{/snippet}
</Sheet>

<Sheet bind:open={mapsOpen} title={s.mapsTitle}>
  <Text as="p" variant="body">{s.mapsBody}</Text>
  <Text as="p" variant="bodyStrong">{mapsAddress}</Text>
  {#snippet footer()}
    <Button variant="primary" size="touch" onclick={sendToMaps}>{s.mapsSend}</Button>
    <Button variant="link" size="touch" onclick={() => (mapsOpen = false)}>{s.mapsCancel}</Button>
  {/snippet}
</Sheet>

<style>
  .today, .schedule { display: grid; align-content: start; min-width: 0; gap: var(--rb-s-3); }
  .today { max-width: 64ch; margin-inline: auto; }
  .pre { order: -2; min-width: 0; }
  .lead { order: -1; }
  .office { min-width: 0; }
  .heading, .brief-heading { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-2); }
  .retake { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-2); padding: var(--rb-s-1) var(--rb-s-4) var(--rb-s-1) var(--rb-s-5); }
  .brief-heading { margin-bottom: var(--rb-s-2); }
  .visits { list-style: none; margin: 0; padding: 0; }
  .visits > li + li { border-top: 1px solid var(--rb-line); }
  .sync { display: grid; grid-template-columns: 1fr auto; gap: var(--rb-s-2); margin: 0; }
  dd { margin: 0; font-variant-numeric: tabular-nums; }
  .stop { display: grid; gap: var(--rb-s-1); overflow-wrap: anywhere; }
</style>
