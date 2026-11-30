<!--
  @component
  What changes before saving, sending or applying: an optional before and after pair with an
  arrow, then label and value rows. `tone` colours a value whose meaning the label already says
  (for example "Warranty: Covered"). Values are caller-formatted and never cut.
-->
<script lang="ts">
  import { t } from '../lib/i18n/index.svelte';
  import Icon from './Icon.svelte';

  type Side = { label: string; value: string; detail?: string };
  type Row = { label: string; value: string; tone?: 'neutral' | 'success' | 'attention' | 'stop' };
  let { title, before, after, rows = [] }: { title?: string; before?: Side; after?: Side; rows?: Row[] } = $props();
</script>

<section class="summary" aria-label={title ?? t('ui.changeSummary.title')}>
  {#if before && after}
    <div class="pair">
      <div class="side">
        <span class="label">{before.label}</span>
        <span class="value" class:long={before.value.length > 12}>{before.value}</span>
        {#if before.detail}<span class="detail">{before.detail}</span>{/if}
      </div>
      <span class="arrow" aria-hidden="true"><Icon name="chev" size={20} /></span>
      <div class="side after">
        <span class="label">{after.label}</span>
        <span class="value" class:long={after.value.length > 12}>{after.value}</span>
        {#if after.detail}<span class="detail">{after.detail}</span>{/if}
      </div>
    </div>
  {/if}
  {#if rows.length}
    <div class="rows">
      <h3 class="title">{title ?? t('ui.changeSummary.title')}</h3>
      <dl>
        {#each rows as row (row.label)}
          <div class="row"><dt>{row.label}</dt><dd class={row.tone ?? 'neutral'}>{row.value}</dd></div>
        {/each}
      </dl>
    </div>
  {/if}
</section>

<style>
  .summary { display: grid; gap: var(--rb-s-3); min-width: 0; color: var(--rb-ink); }
  .pair, .rows { padding: var(--rb-s-4); border-radius: var(--rb-r-md); background: var(--rb-surface); }
  /* Sides wrap onto their own lines when a value cannot share the row; values never break. */
  .pair { display: flex; flex-wrap: wrap; align-items: center; gap: var(--rb-s-3); }
  .side { flex: 1 1 auto; display: grid; gap: var(--rb-s-1); }
  .arrow { flex: none; }
  .after { justify-items: end; text-align: end; }
  .label, .detail, dt { font: var(--rb-t-caption); color: var(--rb-ink-muted); overflow-wrap: anywhere; }
  .value { font: var(--rb-t-title); letter-spacing: -.015em; font-variant-numeric: tabular-nums; word-break: keep-all; overflow-wrap: normal; }
  .after .value { font-weight: 700; }
  /* Long identifiers (serials) use the smaller monospaced line so they fit a phone without breaking. */
  .long { font: var(--rb-t-body-strong); font-family: var(--rb-font-mono); letter-spacing: 0; }
  .arrow { display: grid; place-items: center; width: var(--rb-s-6); height: var(--rb-s-6); border-radius: var(--rb-r-pill); background: var(--rb-bg); }
  .title { margin: 0 0 var(--rb-s-2); font: var(--rb-t-body-strong); }
  dl { display: grid; gap: var(--rb-s-2); margin: 0; }
  .row { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: var(--rb-s-3); }
  dt { font: var(--rb-t-body); }
  dd { margin: 0; font: var(--rb-t-body-strong); text-align: end; font-variant-numeric: tabular-nums; word-break: keep-all; overflow-wrap: normal; }
  .success { color: var(--rb-ok); }
  .attention { color: var(--rb-warn); }
  .stop { color: var(--rb-stop); }
</style>
