<!--
  @component
  Predicted against actual values per period as paired bars (for example repair time per day).
  Bars scale to the largest value; a missing value draws no bar and reads "No data" in the table
  that screen readers get. With no points the chart is replaced by one sentence.
-->
<script lang="ts">
  import { t } from '../lib/i18n/index.svelte';
  type Point = { label: string; predicted: number | null; actual: number | null };
  type Props = { label: string; points: Point[]; unit?: string; series?: { predicted?: string; actual?: string } };
  let { label, points, unit, series }: Props = $props();
  const names = $derived({ predicted: series?.predicted ?? t('ui.compareChart.predicted'), actual: series?.actual ?? t('ui.compareChart.actual') });
  const valid = (v: number | null): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  const max = $derived(Math.max(0, ...points.flatMap((p) => [p.predicted, p.actual]).filter(valid)));
  const height = (v: number | null) => (valid(v) && max > 0 ? (v / max) * 100 : 0);
  const step = $derived(Math.max(1, Math.ceil(points.length / 4)));
  const shown = (i: number) => i === 0 || i === points.length - 1 || (i % step === 0 && points.length - 1 - i >= step / 2);
  const text = (v: number | null) => (valid(v) ? `${v}${unit ? ` ${unit}` : ''}` : t('ui.noData'));
</script>

<figure class="chart">
  <figcaption class="caption">{label}</figcaption>
  {#if points.length}
    <div class="plot" aria-hidden="true" style:--count={points.length}>
      {#each points as point, i (point.label)}
        <div class="group">
          <span class="bar predicted" class:missing={!valid(point.predicted)} style:height={`${height(point.predicted)}%`}></span>
          <span class="bar actual" class:missing={!valid(point.actual)} style:height={`${height(point.actual)}%`}></span>
          <span class="tick" class:hidden={!shown(i)}>{point.label}</span>
        </div>
      {/each}
    </div>
    <div class="legend" aria-hidden="true">
      <span><i class="key predicted"></i>{names.predicted}</span>
      <span><i class="key actual"></i>{names.actual}</span>
    </div>
    <table class="visually-hidden">
      <caption>{label}</caption>
      <thead><tr><th scope="col">{t('ui.compareChart.period')}</th><th scope="col">{names.predicted}</th><th scope="col">{names.actual}</th></tr></thead>
      <tbody>
        {#each points as point (point.label)}
          <tr><th scope="row">{point.label}</th><td>{text(point.predicted)}</td><td>{text(point.actual)}</td></tr>
        {/each}
      </tbody>
    </table>
  {:else}
    <p class="empty">{t('ui.compareChart.empty')}</p>
  {/if}
</figure>

<style>
  .chart { display: grid; gap: var(--rb-s-3); margin: 0; padding: var(--rb-s-4); border-radius: var(--rb-r-md); background: var(--rb-surface); color: var(--rb-ink); min-width: 0; }
  .caption { font: var(--rb-t-body-strong); }
  .plot { display: grid; grid-template-columns: repeat(var(--count), minmax(0, 1fr)); gap: var(--rb-s-1); height: calc(var(--rb-s-8) * 2 + var(--rb-s-6)); padding-bottom: var(--rb-s-5); }
  .group { position: relative; display: flex; align-items: flex-end; justify-content: center; gap: 2px; min-width: 0; }
  .bar { width: min(var(--rb-s-2), 40%); min-height: 0; border-radius: var(--rb-s-1) var(--rb-s-1) 0 0; }
  .predicted { background: var(--rb-line-strong); }
  .actual { background: var(--rb-ink); }
  .missing { visibility: hidden; }
  .tick { position: absolute; top: 100%; left: 50%; transform: translateX(-50%); padding-top: var(--rb-s-2); font: var(--rb-t-caption); color: var(--rb-ink-muted); white-space: nowrap; font-variant-numeric: tabular-nums; }
  .group:first-child .tick { left: 0; transform: none; }
  .group:last-child .tick { left: auto; right: 0; transform: none; }
  .hidden { display: none; }
  .legend { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--rb-s-4); font: var(--rb-t-caption); color: var(--rb-ink-muted); }
  .legend span { display: inline-flex; align-items: center; gap: var(--rb-s-2); }
  .key { width: var(--rb-s-2); height: var(--rb-s-2); border-radius: var(--rb-r-pill); }
  .empty { margin: 0; font: var(--rb-t-body); color: var(--rb-ink-muted); }
  .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
</style>
