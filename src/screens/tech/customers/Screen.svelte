<script lang="ts">
  import { paymentText } from '../job/strings';
  import { technicianCases } from '../messages/inbox';
  import { visitLine } from './visitHistory';
  import { formatDate } from '../../../lib/i18n/index.svelte';
  import { useApp } from '../../../app/context.svelte';
  import { caseCode } from '../../../lib/format/caseCode';
  import { ActiveCaseBar, Badge, Banner, Button, Card, EmptyState, Field, Icon, ListRow, Text } from '../../../ui';
  import { addCustomer, createJob, scheduleText } from '../job/jobs';
  import { selection } from '../job/selection';
  import AddCustomer from './AddCustomer.svelte';
  import { createCustomerScreen } from './customerScreen.svelte';
  import { updateDirectory } from './directory';
  import { s } from './strings';

  import { startDeviceCapture } from '../capture/draft';
  import DeviceForm from './DeviceForm.svelte';
  import type { LocalDevice } from './devices';
  let editing = $state<LocalDevice | 'new' | null>(null);
  const app = useApp();
  const cases = technicianCases(app.repo, app.technicianId);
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

  let captureError = $state(false);
  async function captureDevice(device: LocalDevice, customerId: string) {
    const id = crypto.randomUUID();
    try {
      await startDeviceCapture(id, app.drafts, device);
      await updateDirectory(app, directory => createJob(directory, {
        customerId, deviceId: device.id, device: device.model, kind: 'work_order', fault: '', scheduledAt: '',
      }, { job: crypto.randomUUID(), case: id }, new Date()));
      app.openCase(id);
      location.hash = '#/tech/capture';
    } catch { captureError = true; }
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
      {#if editing}
        <DeviceForm customerId={customer.id} customerName={customer.name} device={editing === 'new' ? undefined : editing}
          oncancel={() => editing = null} ondone={() => { editing = null; screen.retry(customer.id); }} />
      {:else}
        <div class="back"><Button variant="link" icon="back" onclick={() => list.showList()}>{s.allCustomers}</Button></div>
        <Text as="h2" variant="title">{customer.name}</Text>
        <Card padding="none" label={s.contact}>
          <ListRow title={customer.address ?? s.noAddress} label={s.address} />
          <ListRow title={customer.phone ?? s.noPhone} label={s.phone} />
          <ListRow title={customer.email ?? s.noEmail} label={s.email} />
        </Card>
        <Text as="h2" variant="caption" tone="muted">{s.devices}</Text>
        <Button size="touch" icon="plus" onclick={() => editing = 'new'}>{s.addDevice}</Button>
        <Card padding="none">
          {#each list.devices as { id, details: device } (id)}
            {#if device}
              <ListRow title={device.model} meta={[device.manufacturer, device.serialNumber].filter(Boolean).join(' · ')} onclick={() => editing = device}>
                {#snippet trailing()}{device.warrantyUntil ? s.warrantyUntil(device.warrantyUntil) : s.warrantyUnknown}{/snippet}
              </ListRow>
              <Button variant="link" size="touch" icon="camera" onclick={() => captureDevice(device, customer.id)}>{s.faultPhoto}</Button>
              {#if !device.serialNumber}<Button variant="link" size="touch" icon="camera" onclick={() => editing = device}>{s.serialFromPhoto}</Button>{/if}
            {:else}
              <ListRow title={id} meta={s.deviceUnavailable} />
            {/if}
          {:else}
            <p class="empty">{s.noDevices}</p>
          {/each}
        </Card>
        {#if captureError}<Banner kind="attention" title={s.openFailed} />{/if}
        <Text as="h2" variant="caption" tone="muted">{s.jobs}</Text>
        <Card padding="none">
          {#each list.jobs as job (job.id)}
            <ListRow title={job.device} meta={[scheduleText(job.scheduledAt), job.fault].filter(Boolean).join(' · ')}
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
            {@const job = list.jobs.find(row => row.id === visit.visitId)}
            <ListRow title={visitLine(visit, job, $cases?.find(record => record.id === job?.caseId))} meta={formatDate(visit.date)} />
          {:else}
            <p class="empty">{s.noVisits}</p>
          {/each}
        </Card>
      {/if}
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
    {#if !customer && !adding}<Button variant="primary" size="touch" block onclick={newCase}>{s.newCase}</Button>{/if}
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
