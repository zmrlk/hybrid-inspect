<script lang="ts">
  import type { ServiceCard } from '../../../lib/contracts';
  import { SEVERITIES } from '../../../lib/contracts';
  import { Banner, Button, Field, SegmentedControl, Sheet } from '../../../ui';

  let { card, open = $bindable(), saving, error, onsave }: {
    card: ServiceCard; open: boolean; saving: boolean; error: string;
    onsave: (card: ServiceCard) => Promise<void>;
  } = $props();

  const fields = [
    ['equipment', 'Model'], ['serialNumber', 'Serial number'], ['symptom', 'Symptom'],
    ['workDone', 'Work done'], ['nextStep', 'Next step'],
  ] as const;
  let values = $state({ equipment: '', serialNumber: '', symptom: '', workDone: '', nextStep: '' });
  type Level = NonNullable<ServiceCard['severity']> | 'NONE';
  const levels: { value: Level; label: string }[] = [
    { value: 'NONE', label: 'Unspecified' },
    ...SEVERITIES.map(level => ({ value: level, label: level[0] + level.slice(1).toLowerCase() })),
  ];
  let severity = $state<Level>('NONE');
  $effect(() => {
    if (open) {
      for (const [key] of fields) values[key] = card[key] ?? '';
      severity = card.severity ?? 'NONE';
    }
  });

  function submit() {
    const edited: ServiceCard = { ...card, severity: severity === 'NONE' ? null : severity };
    for (const [key] of fields) edited[key] = values[key].trim() || null;
    return onsave(edited);
  }
</script>

<Sheet title="Edit service card" bind:open>
  {#each fields as [key, label]}
    <Field {label} bind:value={values[key]} disabled={saving} mono={key === 'serialNumber'} multiline={key === 'symptom' || key === 'workDone' || key === 'nextStep'} />
  {/each}
  <SegmentedControl label="Severity" options={levels} bind:value={severity} />
  {#snippet footer()}
    {#if error}<Banner kind="stop" title={error} />{/if}
    <Button variant="primary" size="touch" disabled={saving} onclick={submit}>{saving ? 'Saving…' : 'Save card on this device'}</Button>
  {/snippet}
</Sheet>
