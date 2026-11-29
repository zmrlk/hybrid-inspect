<script lang="ts">
  import { t } from '../lib/i18n/index.svelte';
  import Icon from './Icon.svelte';
  import type { TabItem } from './types';

  type Capture = { href: string; label: string; current?: boolean; onclick?: (event: MouseEvent) => void };
  /** `floating` is a dark pill inset from the screen edges that leaves content visible around it. */
  let { label, items, capture, variant = 'bar' }: { label: string; items: TabItem[]; capture?: Capture; variant?: 'bar' | 'floating' } = $props();
  const half = $derived(Math.ceil(items.length / 2));
  const columns = $derived(capture ? half * 2 + 1 : items.length);
</script>

{#snippet tab(item: TabItem)}
  {@const unread = item.badge ?? item.count ?? 0}
  <a class="tab" href={item.href} aria-current={item.current ? 'page' : undefined}
    aria-label={unread > 0 ? t('ui.bottomBar.unread', item.label, unread) : undefined}>
    <span class="pill"><Icon name={item.icon} /></span>
    <span>{item.label}</span>
    {#if unread > 0}<span class="dot" aria-hidden="true">{unread}</span>{/if}
  </a>
{/snippet}

<nav class="bar" class:floating={variant === 'floating'} aria-label={label} style:--columns={columns}>
  {#each items.slice(0, half) as item (item.label)}{@render tab(item)}{/each}
  {#if capture}
    <a class="capture" href={capture.href} onclick={capture.onclick} aria-current={capture.current ? 'page' : undefined}>
      <Icon name="camera" size={24} /><span>{capture.label}</span>
    </a>
  {/if}
  {#each items.slice(half) as item (item.label)}{@render tab(item)}{/each}
</nav>

<style>
  .bar { display: grid; grid-template-columns: repeat(var(--columns), minmax(0, 1fr)); align-items: center; min-height: var(--rb-nav-h); padding: var(--rb-s-2) var(--rb-s-2) var(--rb-s-4); border-top: 1px solid var(--rb-line); background: var(--rb-surface); }
  a { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--rb-s-1); min-height: var(--rb-hit); font: var(--rb-t-caption); text-decoration: none; }
  .tab { position: relative; color: var(--rb-ink-muted); }
  .pill { display: grid; place-items: center; width: min(100%, var(--rb-hit)); height: var(--rb-s-6); border-radius: var(--rb-r-pill); }
  .tab[aria-current] { color: var(--rb-ink); font-weight: 600; }
  .tab[aria-current] .pill, .tab:active .pill { background: var(--rb-surface-strong); }
  .dot { position: absolute; top: 0; right: var(--rb-s-2); padding: 0 var(--rb-s-1); min-width: var(--rb-s-4); text-align: center; border-radius: var(--rb-r-pill); background: var(--rb-ink); color: var(--rb-bg); }
  .capture { justify-self: center; width: min(100%, var(--rb-capture)); border-radius: var(--rb-r-lg); background: var(--rb-action); color: var(--rb-on-action); font-weight: 600; box-shadow: var(--rb-sh-float); }
  .capture:active { opacity: .8; }
  .floating { min-height: 0; margin: 0 var(--rb-s-4) var(--rb-s-2); padding: var(--rb-s-2); border: 0; border-radius: var(--rb-r-pill); background: var(--rb-card-dark); box-shadow: var(--rb-sh-float); }
  .floating .tab { color: var(--rb-on-dark-muted); }
  .floating .tab[aria-current] { color: var(--rb-on-dark); }
  .floating .tab[aria-current] .pill, .floating .tab:active .pill { background: var(--rb-line-dark); }
  .floating .dot { background: var(--rb-on-dark); color: var(--rb-card-dark); }
  .floating .capture { background: var(--rb-on-dark); color: var(--rb-card-dark); box-shadow: none; border-radius: var(--rb-r-pill); }
  a:focus-visible { outline: 2px solid var(--rb-focus); outline-offset: 2px; }
  .floating a:focus-visible { outline-color: var(--rb-on-dark); }
</style>
