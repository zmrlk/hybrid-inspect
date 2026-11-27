<!--
  @component
  Phone tab bar: sections around a large round Capture action in the middle. Capture is
  optional (roles without capture rights get the tabs only); its label is real link text,
  hidden visually, so the link has the same accessible name everywhere. `count` puts an
  unread number on a tab; `current` marks the open section.
-->
<script lang="ts">
  import Icon from './Icon.svelte';
  import type { TabItem } from './types';

  type Capture = { href: string; label: string; current?: boolean };
  let { label, items, capture }: { label: string; items: TabItem[]; capture?: Capture } = $props();
  const half = $derived(Math.ceil(items.length / 2));
  const columns = $derived(items.length + (capture ? 1 : 0));
</script>

{#snippet tab(item: TabItem)}
  <a class="tab" href={item.href} aria-current={item.current ? 'page' : undefined}>
    <Icon name={item.icon} />
    <span>{item.label}</span>
    {#if item.count}<span class="dot" aria-label="{item.count} unread">{item.count}</span>{/if}
  </a>
{/snippet}

<nav class="bar" aria-label={label} style:--columns={columns}>
  {#each items.slice(0, half) as item (item.label)}{@render tab(item)}{/each}
  {#if capture}
    <a class="capture" class:current={capture.current} href={capture.href} aria-current={capture.current ? 'page' : undefined}>
      <Icon name="camera" size={28} /><span class="visually-hidden">{capture.label}</span>
    </a>
  {/if}
  {#each items.slice(half) as item (item.label)}{@render tab(item)}{/each}
</nav>

<style>
  .bar { font: var(--rb-t-caption); display: grid; grid-template-columns: repeat(var(--columns), 1fr); align-items: start; padding: var(--rb-s-2) var(--rb-s-2) var(--rb-s-5); background: var(--rb-surface); box-shadow: 0 -1px 0 var(--rb-line-subtle); }
  .tab { position: relative; display: grid; justify-items: center; gap: var(--rb-s-1); min-height: var(--rb-hit); padding-top: var(--rb-s-1); color: var(--rb-ink-muted); text-decoration: none; font: var(--rb-t-caption); border-radius: var(--rb-r-md); }
  .tab[aria-current='page'] { color: var(--rb-ink); }
  .tab:active { background: var(--rb-surface-strong); }
  .dot { position: absolute; top: 0; right: var(--rb-s-4); min-width: 20px; height: 20px; padding: 0 var(--rb-s-1); border-radius: var(--rb-r-pill); background: var(--rb-ink); color: var(--rb-surface); font: var(--rb-t-caption); line-height: 20px; text-align: center; }
  .capture { justify-self: center; display: grid; place-items: center; width: var(--rb-capture); height: var(--rb-capture); margin-top: calc(-1 * var(--rb-s-5)); border-radius: 50%; background: var(--rb-action); color: var(--rb-on-action); box-shadow: 0 0 0 4px var(--rb-surface), var(--rb-sh-float); }
  .capture.current { box-shadow: 0 0 0 4px var(--rb-surface), 0 0 0 6px var(--rb-action); }
  .capture:active { background: var(--rb-ink-muted); }
  a:focus-visible { outline: 2px solid var(--rb-focus); outline-offset: 2px; }
  .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
</style>
