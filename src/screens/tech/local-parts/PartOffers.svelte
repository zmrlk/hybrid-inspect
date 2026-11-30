<!-- @component Demo shop offers for the parts of one catalogue action; the caller passes only actions the case gate allowed. -->
<script lang="ts">
  import type { FieldAction } from '../../../domain';
  import { Badge, Card, ListRow, Text } from '../../../ui';
  import { locale } from '../../../lib/i18n/index.svelte';
  import { partOffers } from './catalog';
  import { s } from './strings';

  let { action }: { action: FieldAction } = $props();
  const parts = $derived(partOffers(action.packId, action.parts.map(part => part.partNumber)));
  const price = $derived(new Intl.NumberFormat(locale(), { style: 'currency', currency: 'PLN' }));
  const km = $derived(new Intl.NumberFormat(locale(), { style: 'unit', unit: 'kilometer' }));
</script>

{#each parts as part (part.code)}
  <section aria-label={s.title}>
    <Text as="h3" variant="caption" tone="muted">{s.needed(part.code, part.offers.filter(offer => offer.available).length)}</Text>
    <Card padding="none">
      {#each part.offers as offer (offer.shop)}
        <ListRow compact title={offer.shop} meta={[price.format(offer.pln), km.format(offer.km), offer.available ? s.yes : s.no].join(' · ')}>
          {#snippet trailing()}<Badge tone="neutral">{s.unverified}</Badge>{/snippet}
        </ListRow>
      {/each}
    </Card>
  </section>
{/each}

<style>
  section { display: grid; gap: var(--rb-s-2); min-width: 0; }
</style>
