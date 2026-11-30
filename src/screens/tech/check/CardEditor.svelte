<script lang="ts">
  import type { ServiceCard } from '../../../lib/contracts';
  import { SEVERITIES } from '../../../lib/contracts';
  import { Banner, Button, Field, SegmentedControl, Sheet } from '../../../ui';
  import { strings as s } from './strings';

  let { card, open = $bindable(), saving, error, onsave }: {
    card: ServiceCard; open: boolean; saving: boolean; error: string;
    onsave: (card: ServiceCard) => Promise<void>;
  } = $props();

  const fields = [
    ['equipment', 'fieldModel'], ['serialNumber', 'fieldSerial'], ['symptom', 'fieldSymptom'],
    ['workDone', 'fieldWorkDone'], ['nextStep', 'fieldNextStep'],
  ] as const;
  let values = $state({ equipment: '', serialNumber: '', symptom: '', workDone: '', nextStep: '' });
  type Level = NonNullable<ServiceCard['severity']> | 'NONE';
  const severityKeys = { LOW: 'severityLow', MEDIUM: 'severityMedium', HIGH: 'severityHigh', CRITICAL: 'severityCritical' } as const;
  const levels: { value: Level; label: string }[] = $derived([
    { value: 'NONE', label: s.severityNone },
    ...SEVERITIES.map(level => ({ value: level, label: s[severityKeys[level]] })),
  ]);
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

<Sheet title={s.editCard} bind:open>
  {#each fields as [key, label]}
    <Field label={s[label]} bind:value={values[key]} disabled={saving} mono={key === 'serialNumber'} multiline={key === 'symptom' || key === 'workDone' || key === 'nextStep'} />
  {/each}
  <SegmentedControl label={s.severity} options={levels} bind:value={severity} />
  {#snippet footer()}
    {#if error}<Banner kind="stop" title={error} />{/if}
    <Button variant="primary" size="touch" disabled={saving} onclick={submit}>{saving ? s.saving : s.saveCard}</Button>
  {/snippet}
</Sheet>
