<script lang="ts">
  import { Badge, Button, Card, Field, ListRow, SegmentedControl, Text } from '../../../ui';
  import type { ServiceCard } from '../../../lib/contracts';
  import { locale } from '../../../lib/i18n/index.svelte';
  import type { Job } from '../customers/directory';
  import type { JobStore } from '../job/jobScreen.svelte';
  import { cardPartCode, deviceParts, sortedOffers, type Offer, type Sort } from './catalog';
  import { recordOrder } from './order';
  import { s } from './strings';

  let { job, store, card }: { job: Job; store: JobStore; card?: ServiceCard } = $props();
  const parts = $derived(deviceParts(card?.equipment || job.device));
  let entered = $state<string | null>(null);
  let code = $derived(entered ?? cardPartCode(parts, card));
  const part = $derived(parts.find(p => p.code === code.trim().toUpperCase()));
  let sort = $state<Sort>('distance');
  let saving = $state(false);
  const price = $derived(new Intl.NumberFormat(locale(), { style: 'currency', currency: 'PLN' }));
  const km = $derived(new Intl.NumberFormat(locale(), { style: 'unit', unit: 'kilometer' }));

  async function order(offer: Offer) {
    if (!part || !offer.available || saving) return;
    const item = { code: part.code, shop: offer.shop, pln: offer.pln };
    saving = true;
    try { await store.save(d => recordOrder(d, job.id, item, new Date())); }
    finally { saving = false; }
  }
</script>

{#if parts.length || job.localOrders?.length}
  <section aria-label={s.title}>
    <Text as="h2" variant="bodyStrong">{s.title}</Text>
    {#if parts.length}
      <Field label={s.code} value={code} oninput={e => { entered = (e.target as HTMLInputElement).value; }} mono />
    {/if}
    {#if part}
      <SegmentedControl label={s.sort} options={[{ value: 'distance', label: s.distance }, { value: 'availability', label: s.availability }]} bind:value={sort} />
      {#each sortedOffers(part.offers, sort) as offer (offer.shop)}
        <Card>
          <ListRow title={offer.shop} meta={[price.format(offer.pln), km.format(offer.km), offer.available ? s.yes : s.no].join(' · ')} />
          <Badge>{s.unverified}</Badge>
          {#if offer.available && !job.closedAt && !job.localOrders?.some(item => item.code === part?.code)}
            <Button size="touch" variant="link" disabled={saving} onclick={() => order(offer)}>{s.order}</Button>
          {/if}
        </Card>
      {/each}
    {:else if code}<Text as="p" variant="body">{s.empty}</Text>{/if}
    {#each job.localOrders ?? [] as item (item.code)}
      <Text as="p" variant="body">{s.ordered} · {item.code} · {item.shop} · {price.format(item.pln)}</Text>
    {/each}
  </section>
{/if}

<style>
  section { display: grid; gap: var(--rb-s-2); min-width: 0; }
</style>
