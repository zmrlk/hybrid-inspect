<!--
  @component
  Shortcut tiles: an icon over a short name, one tap starts common work (New job, Add customer,
  Manual, Ask network). Up to four tiles share a row; five and six split into two even rows.
  `count` adds a number to the tile and to its accessible name; zero hides it.
-->
<script lang="ts">
  import Icon from './Icon.svelte';
  import type { IconName } from './icons';

  type Shortcut = { label: string; icon: IconName; href?: string; onclick?: (event: MouseEvent) => void; count?: number; disabled?: boolean };
  let { label, items }: { label: string; items: Shortcut[] } = $props();
  const columns = $derived(items.length <= 4 ? Math.max(items.length, 1) : Math.ceil(items.length / 2));
</script>

<nav class="tiles" aria-label={label} style:--columns={columns}>
  {#each items as item (item.label)}
    {@const count = item.count ?? 0}
    {#if item.href && !item.disabled}
      <a class="tile" href={item.href} onclick={item.onclick}>
        <span class="glyph"><Icon name={item.icon} />{#if count > 0}<span class="count" aria-hidden="true">{count}</span>{/if}</span>
        <span class="name">{item.label}{#if count > 0}<span class="visually-hidden">, {count}</span>{/if}</span>
      </a>
    {:else}
      <button class="tile" type="button" disabled={item.disabled} onclick={item.onclick}>
        <span class="glyph"><Icon name={item.icon} />{#if count > 0}<span class="count" aria-hidden="true">{count}</span>{/if}</span>
        <span class="name">{item.label}{#if count > 0}<span class="visually-hidden">, {count}</span>{/if}</span>
      </button>
    {/if}
  {/each}
</nav>

<style>
  .tiles { display: grid; grid-template-columns: repeat(var(--columns), minmax(0, 1fr)); gap: var(--rb-s-2); }
  .tile {
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--rb-s-2);
    min-width: 0; min-height: calc(var(--rb-hit) + var(--rb-s-5)); padding: var(--rb-s-3) var(--rb-s-1);
    border: 0; border-radius: var(--rb-r-md); background: var(--rb-surface); color: var(--rb-ink);
    font: var(--rb-t-caption); text-align: center; text-decoration: none; cursor: pointer;
    transition: background-color var(--rb-dur-fast) var(--rb-ease);
  }
  .name { max-width: 100%; overflow-wrap: anywhere; hyphens: auto; }
  .glyph { position: relative; display: inline-grid; }
  .count {
    position: absolute; bottom: calc(100% - var(--rb-s-2)); left: calc(100% - var(--rb-s-2)); min-width: var(--rb-s-5); padding: 0 var(--rb-s-1);
    border-radius: var(--rb-r-pill); background: var(--rb-ink); color: var(--rb-bg);
    font: var(--rb-t-caption); font-variant-numeric: tabular-nums; white-space: nowrap;
  }
  .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  .tile:active { background: var(--rb-surface-strong); }
  .tile:disabled { background: var(--rb-disabled); color: var(--rb-on-disabled); cursor: not-allowed; }
  .tile:focus-visible { outline: 2px solid var(--rb-focus); outline-offset: 2px; }
  @media (hover: hover) and (pointer: fine) { .tile:hover:not(:disabled) { background: var(--rb-surface-strong); } }
  @media (prefers-reduced-motion: reduce) { .tile { transition: none; } }
</style>
