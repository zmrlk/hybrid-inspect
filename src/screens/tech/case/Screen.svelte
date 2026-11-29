<script lang="ts">
  import { onDestroy } from 'svelte';
  import { DraftStoreError } from '../../../lib/drafts/activeCaseDraft';
  import { caseCode } from '../../../lib/format/caseCode';
  import { useApp } from '../../../app/context.svelte';
  import { t } from '../../../lib/i18n/index.svelte';
  import { Banner, Button, Card, CaseCard, CheckItem, ListRow, Text, type StepState } from '../../../ui';
  import { visitTime } from '../today/today.svelte';
  import { continueVisit, nextAction, readVisitCase, stages, type VisitCase } from './visit';

  const app = useApp();
  const date = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
  const kinds = { commissioning: 'Commissioned', service: 'Service', repair: 'Repair' };
  let current = $state.raw<VisitCase | null>(null);
  let loading = $state(true);
  let error = $state('');
  let reloadOnRetry = $state(false);
  let checked = $state<string[]>([]);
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
  const history = $derived.by(() => {
    if (!current) return [];
    const { device } = current;
    const events = [...device.serviceHistory].sort((a, b) => b.date.localeCompare(a.date))
      .map((event) => ({ key: event.date + event.kind + (event.visitId ?? ''), title: date.format(new Date(event.date)) + ' · ' + kinds[event.kind] }));
    if (!device.serviceHistory.some((event) => event.kind === 'commissioning')) events.push({
      key: 'commissioning',
      title: device.commissionedAt ? date.format(new Date(device.commissionedAt)) + ' · Commissioned' : 'Commissioning date not recorded',
    });
    return events;
  });

  $effect(() => {
    const id = app.activeCaseId;
    const repo = app.repo;
    const technicianId = app.technicianId;
    revision;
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
          if (value && nextAction(value) !== (current && nextAction(current))) checked = [];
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

  function toggle(item: string, on: boolean) {
    checked = on ? [...checked, item] : checked.filter((value) => value !== item);
  }

  async function advance() {
    if (!current || busy) return;
    const displayed = current;
    const repo = app.repo;
    busy = true;
    try {
      const route = await continueVisit(app, displayed);
      if (!mounted || app.activeCaseId !== displayed.id || repo !== app.repo) return;
      if (route) location.hash = route;
      else revision++;
    } catch {
      if (mounted) error = 'The visit could not be updated. Try again.';
    } finally { busy = false; }
  }
</script>

<div class="case">
  {#if loading}
    <p role="status">Opening the visit…</p>
  {:else if !current}
    <Text as="h1" variant="title">Case</Text>
    {#if error}<Banner kind="stop" title={error} />
    {:else}<Banner kind="attention" title="Visit unavailable" />{/if}
    <div class="controls">
      {#if error}
        <Button variant="primary" size="touch" onclick={() => reloadOnRetry ? location.reload() : revision++}>
          {reloadOnRetry ? 'Reload visit' : 'Try again'}
        </Button>
      {/if}
      <Button variant={error ? 'secondary' : 'primary'} size="touch" href="#/tech/today">Back to Today</Button>
    </div>
  {:else}
    <CaseCard caseId={caseCode({ id: current.id })} time={visitTime(current.visit.plannedStart)}
      model={current.shared?.payload.card.equipment || current.device.model} serial={current.device.serialNumber}
      symptom={current.shared?.payload.card.symptom ?? current.order.reportedSymptom}
      tone={current.shared?.decision?.kind === 'stop' ? 'stop' : 'success'} {steps} />
    {#if error}<Banner kind="stop" title={error} />{/if}
    {#if action}
      <section class="step">
        <Text as="h1" variant="title">{action.title}</Text>
        <ul aria-label="Checklist">
          {#each action.items as item, i (item)}
            <li><CheckItem label={item} number={i + 1} checked={checked.includes(item)} onchange={(on) => toggle(item, on)} /></li>
          {/each}
        </ul>
        <Button variant="primary" size="touch" block disabled={busy || !app.session.can('case.capture')} onclick={advance}>
          {busy ? 'Opening…' : action.label}
        </Button>
      </section>
    {:else}
      <section class="step">
        <Text as="h1" variant="title">{completed ? 'Visit completed' : 'Visit cancelled'}</Text>
        <Button size="touch" block href="#/tech/today">Back to Today</Button>
      </section>
    {/if}
    <Button variant="link" size="touch" href="#/tech/docs" icon="doc">{t('route./tech/docs')}</Button>
    <section class="step">
      <Text as="h2" variant="eyebrow">Service history</Text>
      <Card>
        <ol aria-label="Service history">
          {#each history as event (event.key)}<li><ListRow compact title={event.title} /></li>{/each}
        </ol>
      </Card>
    </section>
  {/if}
</div>

<style>
  .case { display: grid; align-content: start; gap: var(--rb-s-4); min-width: 0; max-width: 64ch; margin-inline: auto; }
  .step { display: grid; gap: var(--rb-s-3); min-width: 0; }
  ul, ol { display: grid; margin: 0; padding: 0; list-style: none; }
  ul { gap: var(--rb-s-2); }
  .controls { display: flex; flex-wrap: wrap; gap: var(--rb-s-2); }
</style>
