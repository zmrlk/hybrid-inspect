<script lang="ts">
  import { paymentText } from '../job/strings';
  import { useApp } from '../../../app/context.svelte';
  import { caseCode } from '../../../lib/format/caseCode';
  import { ActiveCaseBar, Badge, Banner, Button, Card, EmptyState, Field, Icon, ListRow, Text } from '../../../ui';
  import { addCustomer } from '../job/jobs';
  import { selection } from '../job/selection';
  import AddCustomer from './AddCustomer.svelte';
  import { createCustomerScreen } from './customerScreen.svelte';
  import { updateDirectory } from './directory';
  import { s } from './strings';

  const app = useApp();
  const opened = selection.customer;
  selection.customer = null;
  const screen = createCustomerScreen(undefined, undefined, opened);
  const active = $derived(app.repo.get('cases', app.activeCaseId).catch(() => null));
  let adding = $state(selection.addCustomer);
  selection.addCustomer = false;

  async function saveCustomer(input: Parameters<typeof addCustomer>[1]) {
    const id = 'customer_' + crypto.randomUUID();
    await updateDirectory(app, (directory) => addCustomer(directory, input, id));
    adding = false;
    screen.retry(id);
  }

  function newJob(customerId: string) {
    selection.newJob = { customerId };
    selection.job = null;
    location.hash = '#/tech/job';
  }

  function newCase() {
    app.openCase(crypto.randomUUID());
    location.hash = '#/tech/capture';
  }
</script>

<div class="customers">
  {#await active then current}
    {#if current}
      <ActiveCaseBar caseId={caseCode(current)} model={current.payload.device.model || current.payload.card.equipment || current.deviceId} href="#/tech/case" />
    {/if}
  {/await}

  <div class="heading">
    <Text as="h1" variant="display">{s.title}</Text>
    <Badge tone="solid"><Icon name="shield" size={16} />{s.onPhoneOnly}</Badge>
  </div>

  {#snippet addition()}
    {#if adding}
      <AddCustomer onsave={saveCustomer} oncancel={() => adding = false} />
    {:else}
      <div class="add"><Button size="touch" icon="plus" onclick={() => adding = true}>{s.addCustomer}</Button></div>
    {/if}
  {/snippet}

  {#await screen.listing}
    <p role="status">{s.opening}</p>
  {:then list}
    {@const customer = list.customer}
    {#if customer}
      <div class="back"><Button variant="link" icon="back" onclick={() => list.showList()}>{s.allCustomers}</Button></div>
      <Text as="h2" variant="title">{customer.name}</Text>
      <Card padding="none" label={s.contact}>
        <ListRow title={customer.address ?? 'No address recorded'} meta="Address" />
        <ListRow title={customer.phone ?? 'No phone recorded'} meta="Phone" />
        <ListRow title={customer.email ?? 'No email recorded'} meta="Email" />
      </Card>
      <Text as="h2" variant="caption" tone="muted">{s.devices}</Text>
      <Card padding="none">
        {#each list.devices as { id, details: device } (id)}
          {#if device}
            <ListRow title={device.model} meta={device.serialNumber}>
              {#snippet trailing()}{device.warrantyUntil ? 'Warranty until ' + device.warrantyUntil : 'Warranty date unavailable'}{/snippet}
            </ListRow>
          {:else}
            <ListRow title={id} meta="Device details unavailable on this device" />
          {/if}
        {:else}
          <p class="empty">{s.noDevices}</p>
        {/each}
      </Card>
      <Text as="h2" variant="caption" tone="muted">{s.jobs}</Text>
      <Card padding="none">
        {#each list.jobs as job (job.id)}
          <ListRow title={job.device} meta={[job.scheduledAt?.replace('T', ' '), job.fault].filter(Boolean).join(' · ')}
            onclick={() => { selection.job = job.id; location.hash = '#/tech/job'; }}>
            {#snippet trailing()}<Badge tone={job.payment.status === 'paid' ? 'success' : job.closedAt ? 'danger' : 'neutral'} text={job.closedAt || job.payment.status === 'paid' ? paymentText(job) : s.open} />{/snippet}
          </ListRow>
        {:else}
          <p class="empty">{s.noJobs}</p>
        {/each}
      </Card>
      <Button size="touch" onclick={() => newJob(customer.id)}>{s.newJob}</Button>
      <Text as="h2" variant="caption" tone="muted">{s.visitHistory}</Text>
      <Card padding="none">
        {#each customer.history as visit (visit.visitId)}
          <ListRow title={visit.summary} meta={visit.date} />
        {:else}
          <p class="empty">{s.noVisits}</p>
        {/each}
      </Card>
    {:else if !list.empty}
      {@render addition()}
      <Field label={s.search} placeholder={s.search} type="search" search bind:value={list.query} />
      <Card padding="none">
        {#each list.matches as row (row.id)}
          <ListRow title={row.name} meta={row.meta} onclick={() => list.select(row.id)}>
            {#snippet trailing()}{#if row.tag}<Badge tone={row.tag.tone}>{row.tag.text}</Badge>{/if}{/snippet}
          </ListRow>
        {:else}
          <p class="empty">{s.noMatches}</p>
        {/each}
      </Card>
    {:else}
      {@render addition()}
      <EmptyState title={s.noFiles} />
    {/if}
    <Button variant="primary" size="touch" block onclick={newCase}>{s.newCase}</Button>
  {:catch}
    <Banner kind="stop" title={s.openFailed} />
    <Button size="touch" block onclick={() => screen.retry()}>{s.tryAgain}</Button>
  {/await}
</div>

<style>
  .customers { display: grid; align-content: start; min-width: 0; gap: var(--rb-s-4); max-width: 64ch; margin-inline: auto; }
  .heading { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-2); }
  .back, .add { justify-self: start; }
  .empty { padding: var(--rb-s-3) var(--rb-s-4); }
</style>
