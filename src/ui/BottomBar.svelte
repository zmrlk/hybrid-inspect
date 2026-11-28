<script lang="ts">
  import Icon from './Icon.svelte';
  import type { TabItem } from './types';

  type Capture = { href: string; label: string; current?: boolean; onclick?: (event: MouseEvent) => void };
  let { label, items, capture }: { label: string; items: TabItem[]; capture?: Capture } = $props();
  const half = $derived(Math.ceil(items.length / 2));
  const columns = $derived(items.length + (capture ? 1 : 0));
  const id = $props.id();
</script>

{#snippet tab(item: TabItem)}
  {@const unread = item.badge ?? item.count ?? 0}
  {@const descriptionId = id + '-unread-' + encodeURIComponent(item.href)}
  <a class="tab" href={item.href} aria-current={item.current ? 'page' : undefined}
    aria-label={unread > 0 ? item.label : undefined} aria-describedby={unread > 0 ? descriptionId : undefined}>
    <span class="pill"><Icon name={item.icon} /></span>
    <span>{item.label}</span>
    {#if unread > 0}<span class="dot" aria-hidden="true">{unread}</span>{/if}
  </a>
  {#if unread > 0}<span hidden id={descriptionId}>{unread} unread</span>{/if}
{/snippet}

<nav class="bar" aria-label={label} style:--columns={columns}>
  {#each items.slice(0, half) as item (item.label)}{@render tab(item)}{/each}
  {#if capture}
    <a class="capture" class:current={capture.current} href={capture.href} onclick={capture.onclick} aria-current={capture.current ? 'page' : undefined}>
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
  .capture.current { outline: 1px solid var(--rb-action); outline-offset: 2px; }
  .capture:active { opacity: .8; }
  a:focus-visible { outline: 2px solid var(--rb-focus); outline-offset: 2px; }
</style>
