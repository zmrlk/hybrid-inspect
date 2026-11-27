<script lang="ts">
  import type { ApprovedPayload, ServiceCard } from '../../lib/contracts';

  let { payload, bytes }: { payload: ApprovedPayload; bytes: number } = $props();

  const LABELS: Record<keyof ServiceCard, string> = {
    equipment: 'Equipment', serialNumber: 'Serial number', symptom: 'Symptom',
    workDone: 'Work done', nextStep: 'Next step', severity: 'Severity',
  };

  let imageUrl = $derived(URL.createObjectURL(payload.image));
  $effect(() => {
    const url = imageUrl;
    return () => URL.revokeObjectURL(url);
  });
</script>

<section class="outbound" aria-labelledby="outbound-title">
  <div class="head">
    <h2 id="outbound-title">What will be sent</h2>
    <span class="label num">{(bytes / 1024).toFixed(1)} KB · version {payload.version}</span>
  </div>
  <div class="body">
    <img src={imageUrl} alt="Masked copy for the cloud" />
    <dl>
      {#each Object.entries(LABELS) as [key, label] (key)}
        <dt>{label}</dt>
        <dd>{payload.card[key as keyof ServiceCard] ?? '—'}</dd>
      {/each}
    </dl>
  </div>
  <p class="stays"><strong>Stays on this device:</strong> the original photo, your raw note and the local review.</p>
</section>

<style>
  .outbound { display: grid; gap: 12px; padding: 16px; border-radius: var(--r-sm); border: 1px solid var(--k-line); background: var(--k-surfaceSubtle); }
  .head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 4px 12px; }
  h2 { font: var(--t-section); }
  .num { font-variant-numeric: tabular-nums; }
  .body { display: grid; grid-template-columns: 120px minmax(0, 1fr); gap: 12px; align-items: start; }
  img { width: 100%; aspect-ratio: 4 / 3; object-fit: cover; border-radius: var(--r-sm); background: var(--k-artBg); }
  dl { margin: 0; display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 4px 12px; font: var(--t-small); }
  dt { color: var(--k-textMuted); }
  dd { margin: 0; overflow-wrap: anywhere; }
  .stays { font: var(--t-small); color: var(--k-textSecondary); }
  @media (max-width: 480px) { .body { grid-template-columns: minmax(0, 1fr); } }
</style>
