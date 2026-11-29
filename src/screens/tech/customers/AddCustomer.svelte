<script lang="ts">
  import { Banner, Button, Card, Field, Text } from '../../../ui';
  import type { NewCustomer } from '../job/jobs';
  import { DEMO_ADDRESS, locateAddress } from './location';
  import { s } from './strings';

  let { onsave, oncancel }: { onsave: (input: NewCustomer) => Promise<void>; oncancel?: () => void } = $props();

  const form = $state<NewCustomer>({ name: '', street: '', flat: '', phone: '', notes: '' });
  let locating = $state(false);
  let saving = $state(false);
  let status = $state('');
  let error = $state('');

  async function useLocation() {
    if (locating) return;
    locating = true;
    status = s.locating;
    const found = await locateAddress();
    locating = false;
    if (found.status === 'found') {
      form.street = found.street;
      status = s.found;
    } else {
      status = found.status === 'denied' ? s.denied : found.status === 'lookup_failed' ? s.lookupFailed : s.unavailable;
    }
  }

  function useDemo() {
    form.street = DEMO_ADDRESS;
    status = s.demo;
  }

  async function save() {
    if (saving) return;
    error = '';
    if (!form.name.trim()) { error = s.nameRequired; return; }
    saving = true;
    try {
      await onsave({ ...form });
    } catch (cause) {
      error = cause instanceof Error ? cause.message : s.saveFailed;
    } finally { saving = false; }
  }
</script>

<Card label={s.addCustomer}>
  <form class="form" onsubmit={(e) => { e.preventDefault(); void save(); }}>
    <Text as="h2" variant="title">{s.addCustomer}</Text>
    <Field label={s.name} bind:value={form.name} error={error === s.nameRequired ? error : undefined} />
    <div class="location">
      <Text as="p" variant="caption" tone="muted">{s.locationNotice}</Text>
      <div class="actions">
        <Button size="touch" icon="pin" disabled={locating} onclick={useLocation}>{s.useLocation}</Button>
        <Button size="touch" variant="link" onclick={useDemo}>{s.useDemo}</Button>
      </div>
      {#if status}<p class="status" role="status">{status}</p>{/if}
    </div>
    <Field label={s.street} bind:value={form.street} multiline hint={form.street && status === s.found ? s.osmCredit : undefined} />
    <Field label={s.flat} bind:value={form.flat} />
    <Field label={s.phone} type="tel" bind:value={form.phone} />
    <Field label={s.notes} bind:value={form.notes} />
    {#if error && error !== s.nameRequired}<Banner kind="stop" title={error} />{/if}
    <Text as="p" variant="caption" tone="muted">{s.onPhone}</Text>
    <div class="actions">
      <Button variant="primary" size="touch" type="submit" disabled={saving}>{s.save}</Button>
      {#if oncancel}<Button variant="link" size="touch" onclick={oncancel}>{s.cancel}</Button>{/if}
    </div>
  </form>
</Card>

<style>
  .form, .location { display: grid; gap: var(--rb-s-3); min-width: 0; }
  .actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--rb-s-2); }
  .status { margin: 0; overflow-wrap: anywhere; }
</style>
