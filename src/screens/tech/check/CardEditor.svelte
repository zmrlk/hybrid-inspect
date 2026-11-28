<script lang="ts">
  import type { ServiceCard } from '../../../lib/contracts';
  import { SEVERITIES } from '../../../lib/contracts';
  import { Button, Field, Sheet } from '../../../ui';

  let { card, open = $bindable(), saving, error, onsave }: {
    card: ServiceCard; open: boolean; saving: boolean; error: string;
    onsave: (card: ServiceCard) => Promise<void>;
  } = $props();

  const fields = [
    ['equipment', 'Model'], ['serialNumber', 'Serial number'], ['symptom', 'Symptom'],
    ['workDone', 'Work done'], ['nextStep', 'Next step'],
  ] as const;
  let values = $state({ equipment: '', serialNumber: '', symptom: '', workDone: '', nextStep: '' });
  let severity = $state<ServiceCard['severity']>(null);
  $effect(() => {
    if (open) {
      for (const [key] of fields) values[key] = card[key] ?? '';
      severity = card.severity;
    }
  });

  function submit() {
    const edited: ServiceCard = { ...card, severity };
    for (const [key] of fields) edited[key] = values[key].trim() || null;
    return onsave(edited);
  }
</script>

<Sheet title="Edit service card" bind:open>
  {#each fields as [key, label]}
    <Field {label} bind:value={values[key]} disabled={saving} mono={key === 'serialNumber'} multiline={key === 'symptom' || key === 'workDone' || key === 'nextStep'} />
  {/each}
  <fieldset>
    <legend>Severity</legend>
    {#each [null, ...SEVERITIES] as level}
      <label><input type="radio" name="severity" bind:group={severity} value={level} disabled={saving} />{level?.toLowerCase() ?? 'Unspecified'}</label>
    {/each}
  </fieldset>
  {#snippet footer()}
    {#if error}<p role="alert">{error}</p>{/if}
    <Button variant="primary" size="touch" disabled={saving} onclick={submit}>{saving ? 'Saving…' : 'Save card on this device'}</Button>
  {/snippet}
</Sheet>

<style>
  fieldset { border: 0; padding: 0; display: flex; flex-wrap: wrap; gap: var(--rb-s-2); }
  legend { font: var(--rb-t-caption); color: var(--rb-ink-muted); }
  label { display: inline-flex; gap: var(--rb-s-2); align-items: center; min-height: var(--rb-hit); text-transform: capitalize; font: var(--rb-t-body); }
  input { accent-color: var(--rb-action); }
  input:focus-visible { outline: 2px solid var(--rb-focus); }
  label:active { background: var(--rb-surface-strong); }
  p { color: var(--rb-stop); }
  @media (prefers-reduced-motion: reduce) { input { transition: none; } }
</style>
