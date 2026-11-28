<script lang="ts">
  import { Banner, Button, Field, ListRow } from '../../../ui';
  import { createCustomerScreen } from './customerScreen.svelte';

  const screen = createCustomerScreen();
</script>

<h1>Customers</h1>
<p>Contact details and visit history stay on this device.</p>
{#await screen.listing}
  <p role="status">Opening local records…</p>
{:then list}
  {@const customer = list.customer}
  {#if customer}
    <Button onclick={() => list.showList()}>All customers</Button>
    <h2>{customer.name}</h2>
    <dl>
      <dt>Address</dt><dd>{customer.address ?? 'No address recorded'}</dd>
      <dt>Phone</dt><dd>{customer.phone ?? 'No phone recorded'}</dd>
      <dt>Email</dt><dd>{customer.email ?? 'No email recorded'}</dd>
    </dl>
    <h3>Devices</h3>
    {#each list.devices as { id, details: device } (id)}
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
  {:else if !list.empty}
    <Field label="Find a customer or device" type="search" bind:value={list.query} />
    {#each list.matches as record (record.id)}
      <ListRow title={record.name} meta={record.address ?? 'No address recorded'} onclick={() => list.select(record.id)} />
    {:else}
      <p>No matching customers.</p>
    {/each}
  {:else}
    <p>No customer files on this device.</p>
  {/if}
{:catch}
  <Banner kind="stop" title="Local customer files could not be opened." />
  <Button onclick={screen.retry}>Try again</Button>
{/await}
