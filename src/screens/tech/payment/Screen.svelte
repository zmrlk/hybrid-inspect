<script lang="ts">
  import { methodText, paymentText } from '../job/strings';
  import { onMount } from 'svelte';
  import { useApp } from '../../../app/context.svelte';
  import { Badge, Banner, Button, Card, EmptyState, Field, ListRow, SegmentedControl, StickyAction, Text } from '../../../ui';
  import type { PaymentMethod } from '../customers/directory';
  import { closeUnpaid, markPaid, money, parseAmount, quoteTotal, unpaidJobs } from '../job/jobs';
  import { createJobStore } from '../job/jobScreen.svelte';
  import { selection } from '../job/selection';
  import { s } from './strings';
  import { s as report } from '../report/strings';
  import CustomerMessage from './CustomerMessage.svelte';

  const app = useApp();
  const store = createJobStore(app);
  onMount(store.load);

  const job = $derived(store.job);
  const customer = $derived(job && store.customer(job.customerId));
  let amount = $state('');
  let method = $state<PaymentMethod>('cash');
  let error = $state('');
  let saving = $state(false);
  let filledFor = '';

  $effect(() => {
    if (job && filledFor !== job.id) {
      filledFor = job.id;
      method = 'cash';
      amount = String(job.payment.status === 'paid' ? job.payment.amountEur : quoteTotal(job.quote));
    }
  });

  const others = $derived(store.directory ? unpaidJobs(store.directory).filter((j) => j.id !== job?.id) : []);

  async function record(paid: boolean) {
    if (!job || saving) return;
    error = '';
    const value = method === 'free' ? 0 : parseAmount(amount);
    if (paid && (value === null || (value === 0 && method !== 'free'))) { error = s.amountInvalid; return; }
    saving = true;
    const now = new Date();
    await store.save((d) => paid ? markPaid(d, job.id, method, value!, now) : closeUnpaid(d, job.id, now));
    saving = false;
  }

  function open(path: string, pick: () => void) {
    pick();
    location.hash = path;
  }
</script>

<div class="payment">
  <Text as="h1" variant="display">{s.title}</Text>
  {#if store.failed}
    <Banner kind="stop" title={s.loadFailed} />
    <Button size="touch" onclick={store.load}>{s.retry}</Button>
  {:else if !store.directory}
    <p role="status">{s.loading}</p>
  {:else if !job}
    <EmptyState title={s.noJob} />
    <Button size="touch" href="#/tech/job">{s.jobs}</Button>
  {:else}
    <Card padding="none">
      <ListRow title={job.device} meta={[customer?.name, s.quoted(money(quoteTotal(job.quote)))].filter(Boolean).join(' · ')} />
    </Card>
    {#if job.payment.status === 'paid'}
      <Banner kind="info" title={paymentText(job)}>{customer ? s.savedHistory(customer.name) : ''}</Banner>
      <div class="row">
        <Button variant="primary" size="touch" onclick={() => open('#/tech/customers', () => { selection.customer = job.customerId; })}>{s.history}</Button>
        <Button size="touch" onclick={() => open('#/tech/report?job=' + encodeURIComponent(job.id), () => { selection.job = job.id; })}>{report.open}</Button>
        <Button size="touch" variant="link" onclick={() => open('#/tech/job', () => { selection.job = job.id; })}>{s.backToJob}</Button>
      </div>
      <CustomerMessage {job} {customer} />
    {:else}
      {#if method !== 'free'}<Field label={s.amount} bind:value={amount} type="text" mono error={error || undefined} />{/if}
      <SegmentedControl label={s.method} bind:value={method}
        options={(['cash', 'card', 'transfer', 'free'] as const).map((value) => ({ value, label: methodText(value) }))} />
      <Text as="p" variant="caption" tone="muted">{s.recordOnly}</Text>
      {#if store.error}<Banner kind="stop" title={store.error} />{/if}
      <StickyAction label={s.markPaid} disabled={saving} onclick={() => record(true)}
        secondary={job.closedAt ? undefined : { label: s.leaveUnpaid, onclick: () => record(false) }} />
    {/if}
    {#if others.length}
      <Text as="h2" variant="caption" tone="muted">{s.unpaid}</Text>
      <Card padding="none">
        {#each others as other (other.id)}
          <ListRow title={other.device} meta={store.customer(other.customerId)?.name} onclick={() => store.pick(other.id)}>
            {#snippet trailing()}<Badge tone="danger" text={paymentText(other)} />{/snippet}
          </ListRow>
        {/each}
      </Card>
    {/if}
  {/if}
</div>

<style>
  .payment { display: grid; align-content: start; min-width: 0; gap: var(--rb-s-4); max-width: 64ch; margin-inline: auto; }
  .row { display: flex; flex-wrap: wrap; gap: var(--rb-s-2); }
</style>
