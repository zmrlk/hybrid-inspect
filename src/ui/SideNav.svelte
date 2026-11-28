<!--
  @component
  Dark side menu for desktop surfaces (network panel, laptop station). The current item is
  marked with `aria-current="page"`; `count` shows a number next to the label.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';

  import type { NavItem } from './types';

  let { brand, label, items, footer, sheet = false, onnavigate }: { brand?: string; label: string; items: NavItem[]; footer?: Snippet; sheet?: boolean; onnavigate?: () => void } = $props();
</script>

{#snippet links()}
  <nav class:sheet aria-label={label}>
    {#each items as item (item.label)}
      <a href={item.href} onclick={onnavigate} aria-current={item.current ? 'page' : undefined}>
        <Icon name={item.icon} size={20} />
        <span class="lbl">{item.label}</span>
        {#if item.count !== undefined}<span class="count">{item.count}</span>{/if}
      </a>
    {/each}
  </nav>
{/snippet}

{#if sheet}
  {@render links()}
{:else}
  <aside class="side">
    <a class="brand" href="#/"><span class="mark" aria-hidden="true"></span>{brand}</a>
    {@render links()}

    {#if footer}<div class="foot">{@render footer()}</div>{/if}
  </aside>
{/if}

<style>
  .side { font: var(--rb-t-body); display: grid; grid-template-rows: auto 1fr auto; gap: var(--rb-s-5); width: var(--rb-rail-width); min-height: 100%; padding: var(--rb-s-5) var(--rb-s-4); background: var(--rb-frame); color: var(--rb-on-frame-muted); }
  .brand { display: inline-flex; align-items: center; gap: var(--rb-s-2); padding: var(--rb-s-1) var(--rb-s-2); color: var(--rb-on-frame); text-decoration: none; font: var(--rb-t-lead); font-weight: 600; letter-spacing: -0.02em; }
  .mark { width: 24px; height: 12px; border-radius: 3px; background: currentColor; }
  nav { display: grid; gap: var(--rb-s-1); align-content: start; }
  nav a { display: flex; align-items: center; gap: var(--rb-s-3); min-height: var(--rb-rail-item); padding: 0 var(--rb-s-3); border-radius: var(--rb-r-nav); color: inherit; text-decoration: none; font: var(--rb-t-body-strong); }
  nav a[aria-current='page'] { background: var(--rb-frame-active); color: var(--rb-on-frame); }
  nav a:active { background: var(--rb-frame-active); }
  a:focus-visible { outline: 2px solid var(--rb-on-frame); outline-offset: 2px; }
  .lbl { flex: 1; min-width: 0; }
  .count { font: var(--rb-t-caption); color: var(--rb-on-frame-muted); font-variant-numeric: tabular-nums; }
  .foot { padding: var(--rb-s-2); font: var(--rb-t-caption); color: var(--rb-on-frame-muted); }
  @media (max-width: 760px) {
    .side { width: 100%; min-height: auto; gap: var(--rb-s-2); padding: var(--rb-s-2) var(--rb-s-4); }
    nav { display: flex; overflow-x: auto; }
    nav a { flex: none; min-height: var(--rb-hit); }
    .brand { min-height: var(--rb-hit); }
  }
  nav.sheet { display: grid; gap: var(--rb-s-1); }
  nav.sheet a { width: auto; min-height: var(--rb-hit); border-radius: var(--rb-r-sm); color: var(--rb-ink); }
  nav.sheet a[aria-current], nav.sheet a:active { background: var(--rb-surface-strong); }
  nav.sheet a:focus-visible { outline-color: var(--rb-focus); }
</style>
