<script lang="ts">
  import { paymentText } from '../job/strings';
  import { onMount } from 'svelte';
  import { useApp } from '../../../app/context.svelte';
  import { summarizeDay, type BackofficeRun } from '../../../ai/backoffice/backoffice';
  import { Badge, Banner, Button, Card, ListRow, ShortcutTiles, Text } from '../../../ui';
  import { loadDirectory, updateDirectory, type CustomerDirectory } from '../customers/directory';
  import { dueFollowUps, loadDemoVisit, localDate, openJobs, unpaidJobs } from '../job/jobs';
  import { selection } from '../job/selection';
  import { dayFacts } from './backoffice';
  import { s } from './strings';

  let { networkVisits }: { networkVisits: number } = $props();
  const app = useApp();
  let directory = $state.raw<CustomerDirectory | null>(null);
  let failed = $state(false);
  let summary = $state<BackofficeRun<string> | null>(null);
  let busy = $state(false);
  const today = localDate(new Date());

  onMount(() => { loadDirectory(app).then((d) => { directory = d; }, () => { failed = true; }); });

  const open = $derived(directory ? openJobs(directory) : []);
  const unpaid = $derived(directory ? unpaidJobs(directory) : []);
  const due = $derived(directory ? dueFollowUps(directory, today) : []);
  const name = (id: string) => directory?.customers.find((c) => c.id === id)?.name;

  function go(path: string, pick: () => void) {
    pick();
    location.hash = path;
  }

  async function demo() {
    const id = 'job_' + crypto.randomUUID();
    try {
      directory = await updateDirectory(app, (d) => loadDemoVisit(d, { job: id, case: crypto.randomUUID() }, new Date()));
      go('#/tech/job', () => { selection.job = id; });
    } catch {
      failed = true;
    }
  }

  async function summarize() {
    if (!directory || busy) return;
    busy = true;
    summary = await summarizeDay(dayFacts(directory, today, networkVisits));
    busy = false;
  }
</script>

<section class="office" aria-label={s.backOffice}>
  <div class="heading">
    <Text as="h2" variant="title">{s.backOffice}</Text>
    {#if unpaid.length}<Badge tone="danger" text={s.unpaid(unpaid.length)} />{/if}
  </div>
  <ShortcutTiles label={s.backOffice} items={[
    { label: s.newJob, icon: 'plus', count: open.length, onclick: () => go('#/tech/job', () => { selection.newJob = { customerId: null }; }) },
    { label: s.addCustomer, icon: 'customers', onclick: () => go('#/tech/customers', () => { selection.addCustomer = true; }) },
    { label: s.loadDemo, icon: 'bolt', onclick: demo },
  ]} />
  {#if failed}<Banner kind="attention" title={s.loadFailed} />{/if}
  {#if open.length || unpaid.length || due.length}
    <Card padding="none">
      {#each open as job (job.id)}
        <ListRow title={job.device} meta={[name(job.customerId), job.scheduledAt?.slice(11)].filter(Boolean).join(' · ')}
          onclick={() => go('#/tech/job', () => { selection.job = job.id; })}>
          {#snippet trailing()}<Badge text={s.open} />{/snippet}
        </ListRow>
      {/each}
      {#each unpaid as job (job.id)}
        <ListRow title={job.device} meta={name(job.customerId)} onclick={() => go('#/tech/payment', () => { selection.job = job.id; })}>
          {#snippet trailing()}<Badge tone="danger" text={paymentText(job)} />{/snippet}
        </ListRow>
      {/each}
      {#each due as job (job.id)}
        <ListRow title={job.device} meta={s.due(job.followUp!.date, job.followUp!.reason)} onclick={() => go('#/tech/job', () => { selection.job = job.id; })}>
          {#snippet trailing()}<Badge tone="attention" text={job.followUp!.date} />{/snippet}
        </ListRow>
      {/each}
    </Card>
  {/if}
  <Card label={s.summary}>
    <div class="heading"><Text variant="caption" tone="muted">{s.summary}</Text>{#if summary}<Badge origin={summary.origin} />{/if}</div>
    {#if busy}<p role="status">{s.working}</p>{:else if summary}<Text as="p" variant="body">{summary.data}</Text>{/if}
    {#if summary?.error && !busy}<Banner kind="no-model" title={s.manual(summary.error)} />{/if}
    <div class="row"><Button size="touch" icon="chip" disabled={busy || !directory} onclick={summarize}>{s.summarize}</Button></div>
  </Card>
</section>

<style>
  .office { display: grid; gap: var(--rb-s-3); min-width: 0; }
  .heading { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--rb-s-2); }
  .row { display: flex; flex-wrap: wrap; gap: var(--rb-s-2); }
</style>
