<script lang="ts">
  import { strings as s } from './strings';
  import { Field } from '../../../ui';
  import type { SiteContact } from '../../../domain';

  let { site = $bindable(), disabled }: { site: SiteContact; disabled: boolean } = $props();
</script>

<div class="fields">
  <Field label={s.street} bind:value={site.addressLine} {disabled} />
  <Field label={s.postalCode} bind:value={site.postalCode} {disabled} />
  <Field label={s.city} bind:value={site.city} {disabled} />
  <Field label={s.contactName} value={site.contactName ?? ''} oninput={e => site.contactName = (e.target as HTMLInputElement).value || null} {disabled} />
  <Field label={s.contactPhone} type="tel" value={site.contactPhone ?? ''} oninput={e => site.contactPhone = (e.target as HTMLInputElement).value || null} {disabled} />
  <Field label={s.accessNotes} value={site.accessNotes ?? ''} oninput={e => site.accessNotes = (e.target as HTMLInputElement).value || null} {disabled} />
</div>
