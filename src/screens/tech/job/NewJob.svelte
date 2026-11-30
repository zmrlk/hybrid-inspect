<script lang="ts">
  import { untrack } from 'svelte';
  import { Banner, Button, Card, Field, ListRow, SegmentedControl, Text } from '../../../ui';
  import AddCustomer from '../customers/AddCustomer.svelte';
  import type { JobKind } from '../customers/directory';
  import { addCustomer, createJob, wallTime, type NewCustomer } from './jobs';
  import type { JobStore } from './jobScreen.svelte';
  import { s } from './strings';

  let { store, customerId, oncreated, oncancel }: {
    store: JobStore; customerId: string | null; oncreated: (id: string) => void; oncancel: () => void;
  } = $props();

  let chosen = $state<string | null>(untrack(() => customerId));
  let deviceId = $state('');
  let adding = $state(false);
  const form = $state({ kind: 'work_order' as JobKind, device: '', fault: '', when: wallTime(new Date()).replace('T', ' ') });
  const customers = $derived(store.directory?.customers ?? []);
  const customer = $derived(customers.find((c) => c.id === chosen));
  const devices = $derived(store.directory?.devices.filter(row => customer?.deviceIds.includes(row.id)) ?? []);
  let error = $state('');

  async function saveCustomer(input: NewCustomer) {
    const id = 'customer_' + crypto.randomUUID();
    if (!await store.save((d) => addCustomer(d, input, id))) throw new Error(store.error);
    chosen = id;
    adding = false;
  }

  async function save() {
    error = '';
    if (!chosen) { error = s.chooseCustomer; return; }
    const id = 'job_' + crypto.randomUUID();
    const ok = await store.save((d) => createJob(d, {
      customerId: chosen!, kind: form.kind, deviceId: deviceId || undefined, device: form.device, fault: form.fault, scheduledAt: form.when.trim().replace(' ', 'T'),
    }, { job: id, case: crypto.randomUUID() }, new Date()));
    if (ok) oncreated(id);
    else error = store.error;
  }
</script>

<Text as="h1" variant="display">{s.newJob}</Text>
<SegmentedControl label={s.kind} bind:value={form.kind} options={[{ value: 'offer', label: s.offer }, { value: 'work_order', label: s.workOrder }]} />
{#if devices.length}
  <label>{s.device}
    <select bind:value={deviceId}>
      <option value="">{s.devicePlaceholder}</option>
      {#each devices as row}<option value={row.id}>{row.model} · {row.serialNumber}</option>{/each}
    </select>
  </label>
{/if}
{#if !deviceId}<Field label={s.device} bind:value={form.device} placeholder={s.devicePlaceholder} />{/if}
<Field label={s.fault} bind:value={form.fault} multiline />
<Field label={s.when} bind:value={form.when} mono />

<Text as="h2" variant="caption" tone="muted">{s.customer}</Text>
{#if adding}
  <AddCustomer onsave={saveCustomer} oncancel={() => adding = false} />
{:else if customer}
  <Card padding="none">
    <ListRow title={customer.name} meta={customer.address ?? s.noAddress}>
      {#snippet trailing()}<Button variant="link" size="touch" onclick={() => { chosen = null; deviceId = ''; }}>{s.change}</Button>{/snippet}
    </ListRow>
  </Card>
{:else}
  {#if customers.length}
    <Card padding="none">
      {#each customers as c (c.id)}
        <ListRow title={c.name} meta={c.address ?? s.noAddress} onclick={() => chosen = c.id} />
      {/each}
    </Card>
  {/if}
  <div class="start"><Button size="touch" icon="plus" onclick={() => adding = true}>{s.addCustomer}</Button></div>
{/if}

{#if error}<Banner kind="attention" title={error} />{/if}
<div class="actions">
  <Button variant="primary" size="touch" disabled={adding} onclick={save}>{s.saveJob}</Button>
  <Button variant="link" size="touch" onclick={oncancel}>{s.cancel}</Button>
</div>

<style>
  label { display: grid; gap: var(--rb-s-2); }
  select { min-height: var(--rb-hit); width: 100%; padding: var(--rb-s-2) var(--rb-s-3);
    font: var(--rb-t-lead); }
  .start { justify-self: start; }
  .actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--rb-s-2); }
</style>
