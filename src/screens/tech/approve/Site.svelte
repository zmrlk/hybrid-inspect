<script lang="ts">
  import { Field } from '../../../ui';
  import type { SiteContact } from '../../../domain';

  let { site = $bindable(), disabled }: { site: SiteContact; disabled: boolean } = $props();
</script>

<div class="fields">
  <Field label="Street address" bind:value={site.addressLine} {disabled} />
  <Field label="Postal code" bind:value={site.postalCode} {disabled} />
  <Field label="City" bind:value={site.city} {disabled} />
  <Field label="Contact name (optional)" value={site.contactName ?? ''} oninput={e => site.contactName = (e.target as HTMLInputElement).value || null} {disabled} />
  <Field label="Contact phone (optional)" type="tel" value={site.contactPhone ?? ''} oninput={e => site.contactPhone = (e.target as HTMLInputElement).value || null} {disabled} />
  <Field label="Access notes (optional)" value={site.accessNotes ?? ''} oninput={e => site.accessNotes = (e.target as HTMLInputElement).value || null} {disabled} />
</div>
