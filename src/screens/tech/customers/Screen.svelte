<script lang="ts">
  import { useApp } from '../../../app/context.svelte';
  import { caseCode } from '../../../lib/format/caseCode';
  import { ActiveCaseBar, Badge, Banner, Button, EmptyState, Field, Icon, ListRow } from '../../../ui';
  import { createCustomerScreen } from './customerScreen.svelte';

  const app = useApp();
  const screen = createCustomerScreen();
  const active = $derived(app.repo.get('cases', app.activeCaseId).catch(() => null));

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
    <h1>Customers</h1>
    <Badge tone="solid"><Icon name="shield" size={16} />On phone only</Badge>
  </div>

  {#await screen.listing}
    <p role="status">Opening local records…</p>
  {:then list}
    {@const customer = list.customer}
    {#if customer}
      <div class="back"><Button variant="link" icon="back" onclick={() => list.showList()}>All customers</Button></div>
      <h2>{customer.name}</h2>
      <dl>
        <dt>Address</dt><dd>{customer.address ?? 'No address recorded'}</dd>
        <dt>Phone</dt><dd>{customer.phone ?? 'No phone recorded'}</dd>
        <dt>Email</dt><dd>{customer.email ?? 'No email recorded'}</dd>
      </dl>
      <h3>Devices</h3>
      <div class="rows">
        {#each list.devices as { id, details: device } (id)}
          {#if device}
            <ListRow title={device.model} meta={device.serialNumber}>
              {#snippet trailing()}{device.warrantyUntil ? 'Warranty until ' + device.warrantyUntil : 'Warranty date unavailable'}{/snippet}
            </ListRow>
          {:else}
            <ListRow title={id} meta="Device details unavailable on this device" />
          {/if}
        {:else}
          <p class="empty">No devices recorded.</p>
        {/each}
      </div>
      <h3>Visit history</h3>
      <div class="rows">
        {#each customer.history as visit (visit.visitId)}
          <ListRow title={visit.summary} meta={visit.date} />
        {:else}
          <p class="empty">No visits recorded.</p>
        {/each}
      </div>
    {:else if !list.empty}
      <Field label="Search customers" placeholder="Search customers" type="search" search bind:value={list.query} />
      <div class="rows">
        {#each list.matches as row (row.id)}
          <ListRow title={row.name} meta={row.meta} onclick={() => list.select(row.id)}>
            {#snippet trailing()}{#if row.tag}<Badge tone={row.tag.tone}>{row.tag.text}</Badge>{/if}{/snippet}
          </ListRow>
        {:else}
          <p class="empty">No matching customers.</p>
        {/each}
      </div>
    {:else}
      <EmptyState title="No customer files on this device." />
    {/if}
    <Button variant="primary" size="touch" block onclick={newCase}>New case</Button>
  {:catch}
    <Banner kind="stop" title="Local customer files could not be opened." />
    <Button size="touch" block onclick={screen.retry}>Try again</Button>
  {/await}
</div>

<style>
  .customers { display: grid; align-content: start; min-width: 0; gap: var(--rb-s-4); max-width: 64ch; margin-inline: auto; }
  .heading { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-2); }
  .back { justify-self: start; }
  h1 { font: var(--rb-t-display); }
  h2 { font: var(--rb-t-title); overflow-wrap: break-word; }
  h3 { font: var(--rb-t-caption); color: var(--rb-ink-muted); }
  dl { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: var(--rb-s-2) var(--rb-s-4); margin: 0; }
  dt { font: var(--rb-t-caption); color: var(--rb-ink-muted); align-self: center; }
  dd { margin: 0; overflow-wrap: break-word; }
  .rows { background: var(--rb-surface); border-radius: var(--rb-r-lg); overflow: clip; }
  .empty { padding: var(--rb-s-3) var(--rb-s-4); color: var(--rb-ink-muted); }
</style>
