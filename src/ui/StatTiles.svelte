<!--
  @component
  Count tiles: icon, quiet label and a large value (visits, devices, unpaid, amount).
  `value` is display text formatted by the caller, including its unit. `null` means the number
  is not known and shows "No data", never zero. A value breaks only at its spaces, never inside
  a number; a tile that cannot fit its value takes a row of its own.
-->
<script lang="ts">
  import { t } from '../lib/i18n/index.svelte';
  import Icon from './Icon.svelte';
  import type { IconName } from './icons';

  type Stat = { label: string; value: string | null; icon: IconName; tone?: 'neutral' | 'success' | 'attention' | 'stop'; detail?: string };
  let { label, items }: { label: string; items: Stat[] } = $props();
</script>

<ul class="stats" aria-label={label}>
  {#each items as item (item.label)}
    <li class="tile">
      <span class="chip {item.tone ?? 'neutral'}" aria-hidden="true"><Icon name={item.icon} size={20} /></span>
      <div class="text">
        <span class="label">{item.label}</span>
        <span class="value" class:empty={item.value === null}>{item.value ?? t('ui.noData')}</span>
        {#if item.detail}<span class="detail">{item.detail}</span>{/if}
      </div>
    </li>
  {/each}
</ul>

<style>
  .stats { display: flex; flex-wrap: wrap; gap: var(--rb-s-2); margin: 0; padding: 0; list-style: none; }
  .tile {
    flex: 1 1 calc(50% - var(--rb-s-2)); display: flex; align-items: center; gap: var(--rb-s-3);
    padding: var(--rb-s-4); border-radius: var(--rb-r-md); background: var(--rb-surface); color: var(--rb-ink);
  }
  @media (min-width: 761px) { .tile { flex-basis: 160px; } }
  .chip { flex: none; display: grid; place-items: center; width: var(--rb-s-6); height: var(--rb-s-6); border-radius: var(--rb-r-pill); background: var(--rb-bg); color: var(--rb-ink); }
  .success { background: var(--rb-ok-bg); color: var(--rb-ok); }
  .attention { background: var(--rb-warn-bg); color: var(--rb-warn); }
  .stop { background: var(--rb-stop-bg); color: var(--rb-stop); }
  .text { display: grid; gap: var(--rb-s-1); }
  .label, .detail { font: var(--rb-t-caption); color: var(--rb-ink-muted); overflow-wrap: anywhere; }
  .value { font: var(--rb-t-title); letter-spacing: -.015em; font-variant-numeric: tabular-nums; word-break: keep-all; overflow-wrap: normal; }
  .empty { font: var(--rb-t-body-strong); color: var(--rb-ink-muted); }
</style>
