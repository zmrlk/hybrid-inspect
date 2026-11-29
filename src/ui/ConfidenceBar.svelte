<!--
  @component
  How sure a check is, from a measured number only. `value` is a ratio from 0 to 1 that the
  caller measured (for example 10 of 12 masked areas found again). Anything else, including
  null, NaN or a value outside 0–1, shows "Not measured" and no bar, so no number is invented.
-->
<script lang="ts">
  import { t } from '../lib/i18n/index.svelte';
  let { label, value, detail }: { label: string; value: number | null; detail?: string } = $props();
  const measured = $derived(typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1);
  const percent = $derived(measured ? Math.round((value as number) * 100) : null);
</script>

<div class="confidence">
  <div class="head">
    <span class="label">{label}</span>
    <span class="value" class:empty={percent === null}>{percent === null ? t('ui.confidence.notMeasured') : `${percent}%`}</span>
  </div>
  {#if percent !== null}
    <div class="meter" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={`${percent}%`}>
      <span class="fill" style:width={`${percent}%`}></span>
    </div>
  {/if}
  {#if detail}<span class="detail">{detail}</span>{/if}
</div>

<style>
  .confidence { display: grid; gap: var(--rb-s-2); min-width: 0; }
  .head { display: flex; align-items: baseline; justify-content: space-between; gap: var(--rb-s-3); }
  .label, .detail { font: var(--rb-t-caption); color: var(--rb-ink-muted); overflow-wrap: anywhere; }
  .value { font: var(--rb-t-body-strong); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .empty { color: var(--rb-ink-muted); }
  /* Ticks like a gauge: the track and the fill share one stripe pattern. */
  .meter, .fill { height: var(--rb-s-4); background: repeating-linear-gradient(to right, var(--tick) 0 2px, transparent 2px 4px); }
  .meter { --tick: var(--rb-line-strong); position: relative; overflow: hidden; border-radius: var(--rb-s-1); }
  .fill { --tick: var(--rb-ink); position: absolute; inset: 0 auto 0 0; }
</style>
