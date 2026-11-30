<script lang="ts">
  import { onMount } from 'svelte';
  import { useApp } from '../../../app/context.svelte';
  import { Badge, Banner, Button, Card, EmptyState, ListRow, Text } from '../../../ui';
  import JobDetail from './JobDetail.svelte';
  import { jobsOf, scheduleText } from './jobs';
  import { createJobStore } from './jobScreen.svelte';
  import NewJob from './NewJob.svelte';
  import { selection } from './selection';
  import { paymentText, s } from './strings';

  const app = useApp();
  const store = createJobStore(app);
  let creating = $state<string | null | false>(selection.newJob ? selection.newJob.customerId : false);
  selection.newJob = null;
  onMount(store.load);

  const jobs = $derived(store.directory ? jobsOf(store.directory).slice().reverse() : []);
  const open = $derived(jobs.filter((j) => !j.closedAt));
  const closed = $derived(jobs.filter((j) => j.closedAt));
  const job = $derived(creating === false ? store.job : undefined);

  function created(id: string) {
    creating = false;
    store.pick(id);
  }
</script>

<div class="job">
  {#if store.failed}
    <Banner kind="stop" title={s.loadFailed} />
    <Button size="touch" onclick={store.load}>{s.retry}</Button>
  {:else if !store.directory}
    <p role="status">{s.loading}</p>
  {:else if creating !== false}
    <NewJob {store} customerId={creating} oncreated={created} oncancel={() => creating = false} />
  {:else if job}
    <div class="back"><Button variant="link" icon="back" onclick={() => store.pick('')}>{s.allJobs}</Button></div>
    {#key job.id}<JobDetail {store} {job} />{/key}
  {:else}
    <Text as="h1" variant="display">{s.jobs}</Text>
    {#if !jobs.length}<EmptyState title={s.noJobs} />{/if}
    {#each [[s.open, open], [s.closed, closed]] as const as [label, rows] (label)}
      {#if rows.length}
        <Text as="h2" variant="caption" tone="muted">{label}</Text>
        <Card padding="none">
          {#each rows as row (row.id)}
            <ListRow title={row.device} meta={[store.customer(row.customerId)?.name, scheduleText(row.scheduledAt)].filter(Boolean).join(' · ')}
              onclick={() => store.pick(row.id)}>
              {#snippet trailing()}<Badge tone={row.payment.status === 'paid' ? 'success' : row.closedAt ? 'danger' : 'neutral'} text={row.closedAt || row.payment.status === 'paid' ? paymentText(row) : s.open} />{/snippet}
            </ListRow>
          {/each}
        </Card>
      {/if}
    {/each}
    <Button variant="primary" size="touch" block icon="plus" onclick={() => creating = null}>{s.newJob}</Button>
  {/if}
</div>

<style>
  .job { display: grid; align-content: start; min-width: 0; gap: var(--rb-s-4); max-width: 64ch; margin-inline: auto; }
  .back { justify-self: start; }
</style>
