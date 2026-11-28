<script lang="ts">
  import { onDestroy } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { DraftStoreError } from '../../../lib/drafts/activeCaseDraft';
  import { useApp } from '../../../app/context.svelte';
  import { Banner, Button, Card, Sheet, Stepper, type StepState } from '../../../ui';
  import { continueVisit, nextAction, readVisitCase, stages, type VisitCase } from './visit';

  const app = useApp();
  const wide = new MediaQuery('(min-width: 761px)');
  const date = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
  let current = $state.raw<VisitCase | null>(null);
  let loading = $state(true);
  let error = $state('');
  let reloadOnRetry = $state(false);
  let checklist = $state(false);
  let busy = $state(false);
  let revision = $state(0);
  let mounted = true;
  onDestroy(() => { mounted = false; });
  const action = $derived(current && nextAction(current));
  const completed = $derived(current?.visit.status === 'completed');
  const steps = $derived(stages.map((label, index) => {
    const state: StepState = completed || (action && index < action.index) ? 'done' : action?.index === index ? 'current' : 'todo';
    return { label, state };
  }));
  const history = $derived([...(current?.device.serviceHistory ?? [])].sort((a, b) => b.date.localeCompare(a.date)));

  $effect(() => {
    const id = app.activeCaseId;
    const repo = app.repo;
    const technicianId = app.technicianId;
    revision;
    checklist = false;
    error = '';
    current = null;
    loading = true;
    let version = 0;
    let stopped = false;
    async function refresh() {
      const requested = ++version;
      try {
        const value = await readVisitCase(app);
        if (!stopped && requested === version) {
          current = value;
          error = '';
        }
      } catch (cause) {
        if (!stopped && requested === version) {
          current = null;
          reloadOnRetry = cause instanceof DraftStoreError;
          error = reloadOnRetry
            ? 'Local draft storage is unavailable. Allow site storage, then reload the visit.'
            : 'Case details could not be loaded. Try again to reopen the visit.';
        }
      } finally {
        if (!stopped && requested === version) loading = false;
      }
    }
    void refresh();
    const offCases = technicianId && repo.subscribe('cases', { technicianId, id }, refresh);
    const offVisits = technicianId && repo.subscribe('visits', { technicianId }, refresh);
    const offDrafts = app.drafts.subscribe(refresh);
    return () => { stopped = true; if (offCases) offCases(); if (offVisits) offVisits(); offDrafts(); };
  });

  async function advance() {
    if (!current || busy) return;
    const displayed = current;
    const repo = app.repo;
    busy = true;
    try {
      const route = await continueVisit(app, displayed);
      if (!mounted || app.activeCaseId !== displayed.id || repo !== app.repo) return;
      checklist = false;
      if (route) location.hash = route;
      else revision++;
    } catch {
      if (mounted) {
        checklist = false;
        error = 'The visit could not be updated. Reopen the checklist to try again.';
      }
    } finally { busy = false; }
  }
</script>

<article class="case">
  <header><h1>Case</h1>
    {#if current}<span>Work order {current.order.id} · Visit {current.visit.sequence}</span>{/if}
  </header>
  {#if error}<Banner kind="stop" title={error} />{/if}
  {#if loading}
    <p role="status">Opening the visit…</p>
  {:else if !current}
    {#if !error}<Banner kind="attention" title="Visit unavailable">Choose a visit assigned to you in Today.</Banner>{/if}
    <div class="controls">
      {#if error}
        <Button variant="primary" size="touch" onclick={() => reloadOnRetry ? location.reload() : revision++}>
          {reloadOnRetry ? 'Reload visit' : 'Try again'}
        </Button>
      {/if}
      <Button variant={error ? 'secondary' : 'primary'} size="touch" href="#/tech/today">Back to Today</Button>
    </div>
  {:else}
    <div class="layout">
      <section class="overview" aria-label="Current visit">
        <div class="identity">
          <p class="eyebrow">Device</p>
          <h2>{current.device.model}</h2>
          <p class="serial">{current.device.serialNumber}</p>
        </div>
        <Card padding="lg" label="Visit progress">
          <div class="progress">
            <Stepper {steps} labels={wide.current} />
            {#if action}
              <h3>{action.title}</h3>
              <div><Button variant="primary" size="touch" onclick={() => checklist = true}>Open checklist</Button></div>
            {:else}
              <h3>{completed ? 'Visit completed' : 'Visit cancelled'}</h3>
              {#if current.visit.outcome}<p>Outcome · {current.visit.outcome.replaceAll('_', ' ')}</p>{/if}
              <div><Button size="touch" href="#/tech/today">Back to Today</Button></div>
            {/if}
          </div>
        </Card>
        <section class="symptom"><h3>Reported symptom</h3><p>{current.order.reportedSymptom}</p></section>
      </section>
      <section class="history" aria-label="Device history">
        <h3>Device history</h3>
        <dl><dt>Commissioned</dt><dd>{current.device.commissionedAt ? date.format(new Date(current.device.commissionedAt)) : 'Date not recorded'}</dd></dl>
        {#if history.length}
          <ol aria-label="Service history">
            {#each history as event}
              <li><time datetime={event.date}>{date.format(new Date(event.date))}</time>
                <div><strong>{event.kind[0].toUpperCase() + event.kind.slice(1)}</strong>
                  {#if event.visitId}<small>{event.visitId}</small>{/if}</div></li>
            {/each}
          </ol>
        {:else}<p>No service history recorded.</p>{/if}
      </section>
    </div>
    {#if action}
      <Sheet bind:open={checklist} title={stages[action.index] + ' checklist'}>
        <p>{current.device.model} · {current.device.serialNumber}</p>
        <ul class="instructions">
          {#each action.items as item (item)}
            <li><label><input type="checkbox" /><span>{item}</span></label></li>
          {/each}
        </ul>
        {#snippet footer()}
          <Button variant="primary" size="touch" block disabled={busy || !app.session.can('case.capture')} onclick={advance}>
            {busy ? 'Opening…' : action.label}
          </Button>
        {/snippet}
      </Sheet>
    {/if}
  {/if}
</article>

<style>
  .case { display: grid; gap: var(--rb-s-5); color: var(--rb-ink); overflow-wrap: anywhere; }
  header { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--rb-s-2) var(--rb-s-4); border-bottom: 1px solid var(--rb-line); padding-bottom: var(--rb-s-4); }
  h1 { font: var(--rb-t-title); }
  header span, .eyebrow, dt, time, small { color: var(--rb-ink-muted); font: var(--rb-t-caption); }
  .layout { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: var(--rb-s-7); }
  .overview, .progress, .history { display: grid; align-content: start; gap: var(--rb-s-4); }
  .identity, .symptom { display: grid; gap: var(--rb-s-1); }
  .identity h2 { font: var(--rb-t-display); }
  .serial { font-family: var(--rb-font-mono); }
  h3 { font: var(--rb-t-lead); }
  .progress h3 { font: var(--rb-t-title); }
  .history { padding-inline-start: var(--rb-s-5); border-inline-start: 1px solid var(--rb-line); }
  dl, dd, ol { margin: 0; padding: 0; }
  dl { display: flex; align-items: baseline; justify-content: space-between; flex-wrap: wrap; gap: var(--rb-s-2); }
  .history ol { list-style: none; }
  .history li { display: grid; grid-template-columns: auto 1fr; align-items: baseline; gap: var(--rb-s-4); padding: var(--rb-s-3) 0; border-top: 1px solid var(--rb-line); }
  .history li div { display: grid; gap: var(--rb-s-1); }
  strong { font: var(--rb-t-body-strong); }
  time, dd { font-variant-numeric: tabular-nums; }
  .instructions { margin: 0; padding: 0; list-style: none; }
  .instructions label { display: flex; align-items: center; min-height: var(--rb-hit); gap: var(--rb-s-3); padding: var(--rb-s-2); border-radius: var(--rb-r-sm); cursor: pointer; transition: background-color var(--rb-dur-fast) var(--rb-ease); }
  .instructions input { flex: none; width: var(--rb-s-5); height: var(--rb-s-5); margin: 0; accent-color: var(--rb-action); }
  .instructions label:active { background: var(--rb-surface-strong); }
  .instructions input:focus-visible { outline: 2px solid var(--rb-focus); outline-offset: 2px; }
  @media (prefers-reduced-motion: reduce) { .instructions label { transition: none; } }
  .controls { display: flex; flex-wrap: wrap; gap: var(--rb-s-2); }
  @media (max-width: 760px) {
    .layout { grid-template-columns: minmax(0, 1fr); gap: var(--rb-s-5); }
    .history { border-inline-start: 0; border-top: 1px solid var(--rb-line); padding: var(--rb-s-4) 0 0; }
  }
</style>
