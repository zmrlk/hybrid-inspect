<script lang="ts">
  import { Field } from '../../../ui';
  import type { SiteContact } from '../../../domain';

  let { site = $bindable(), include = $bindable(false), disabled }: {
    site: SiteContact; include: boolean; disabled: boolean;
  } = $props();
</script>

<section aria-labelledby="site-title">
  <h2 id="site-title">Site and contact</h2>
  <label class="choice">
    <input type="checkbox" bind:checked={include} {disabled} />
    Share site details with the service network
  </label>
  {#if include}
    <div class="fields">
      <Field label="Street address" bind:value={site.addressLine} {disabled} />
      <Field label="Postal code" bind:value={site.postalCode} {disabled} />
      <Field label="City" bind:value={site.city} {disabled} />
      <Field label="Contact name (optional)" value={site.contactName ?? ''} oninput={e => site.contactName = (e.target as HTMLInputElement).value || null} {disabled} />
      <Field label="Contact phone (optional)" type="tel" value={site.contactPhone ?? ''} oninput={e => site.contactPhone = (e.target as HTMLInputElement).value || null} {disabled} />
      <Field label="Access notes (optional)" value={site.accessNotes ?? ''} oninput={e => site.accessNotes = (e.target as HTMLInputElement).value || null} {disabled} />
    </div>
  {/if}
</section>
