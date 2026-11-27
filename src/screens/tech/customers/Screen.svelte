<script lang="ts">
  import { useApp } from '../../../app/context.svelte';
  import { Banner, Button, Field, ListRow } from '../../../ui';
  import { loadDirectory, searchCustomers } from './directory';

  const app = useApp();
  let attempt = $state(0);
  let directory = $derived.by(() => {
    void attempt;
    return loadDirectory(app);
  });
  let query = $state('');
  let selectedId = $state<string | null>(null);
</script>

<h1>Customers</h1>
<p>Contact details and visit history stay on this device.</p>
{#await directory}
  <p role="status">Opening local records…</p>
{:then records}
  {@const customer = records.customers.find((record) => record.id === selectedId)}
  {#if customer}
    <Button onclick={() => selectedId = null}>All customers</Button>
    <h2>{customer.name}</h2>
    <dl>
      <dt>Address</dt><dd>{customer.address ?? 'No address recorded'}</dd>
      <dt>Phone</dt><dd>{customer.phone ?? 'No phone recorded'}</dd>
      <dt>Email</dt><dd>{customer.email ?? 'No email recorded'}</dd>
    </dl>
    <h3>Devices</h3>
    {#each customer.deviceIds as id (id)}
      {@const device = records.devices.find((item) => item.id === id)}
      {#if device}
        <ListRow title={device.model} meta={device.serialNumber}>
          {#snippet below()}{device.warrantyUntil ? 'Warranty until ' + device.warrantyUntil : 'Warranty date unavailable'}{/snippet}
        </ListRow>
      {:else}
        <ListRow title={id} meta="Device details unavailable on this device" />
      {/if}
    {:else}
      <p>No devices recorded.</p>
    {/each}
    <h3>Visit history</h3>
    {#each customer.history as visit (visit.visitId)}
      <ListRow title={visit.summary} meta={visit.date} />
    {:else}
      <p>No visits recorded.</p>
    {/each}
  {:else if records.customers.length}
    <Field label="Find a customer or device" type="search" bind:value={query} />
    {#each searchCustomers(records, query) as record (record.id)}
      <ListRow title={record.name} meta={record.address ?? 'No address recorded'} onclick={() => selectedId = record.id} />
    {:else}
      <p>No matching customers.</p>
    {/each}
  {:else}
    <p>No customer files on this device.</p>
  {/if}
{:catch}
  <Banner kind="stop" title="Local customer files could not be opened." />
  <Button onclick={() => attempt++}>Try again</Button>
{/await}
