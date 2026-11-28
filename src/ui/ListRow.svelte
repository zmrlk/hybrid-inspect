<!--
  @component
  One row of a list: optional leading slot (time, thumbnail, avatar), title, meta line,
  optional trailing slot. With `href` or `onclick` the whole row is the target and shows a
  chevron. Long titles wrap; they are never cut.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  import { unbreakableParts } from './unbreakable';

  type Props = {
    title: string;
    meta?: string;
    href?: string;
    onclick?: (event: MouseEvent) => void;
    leading?: Snippet;
    trailing?: Snippet;
    below?: Snippet;
  };

  let { title, meta, href, onclick, leading, trailing, below }: Props = $props();
  const interactive = $derived(Boolean(href || onclick));
</script>

{#snippet words(text: string)}{#each unbreakableParts(text) as part, i (i)}{#if part.keep}<span class="keep">{part.text}</span>{:else}{part.text}{/if}{/each}{/snippet}

{#snippet body()}
  {#if leading}<span class="lead">{@render leading()}</span>{/if}
  <span class="text">
    <span class="title">{@render words(title)}</span>
    {#if meta}<span class="meta">{@render words(meta)}</span>{/if}
    {#if below}<span class="below">{@render below()}</span>{/if}
  </span>
  {#if trailing}<span class="trail">{@render trailing()}</span>{/if}
  {#if interactive && !trailing}<span class="chev"><Icon name="chev" size={20} /></span>{/if}
{/snippet}

{#if href}
  <a class="row" {href} {onclick}>{@render body()}</a>
{:else if onclick}
  <button class="row" type="button" {onclick}>{@render body()}</button>
{:else}
  <div class="row">{@render body()}</div>
{/if}

<style>
  .row {
    display: flex; align-items: flex-start; gap: var(--rb-s-3); width: 100%;
    min-height: var(--rb-hit); padding: var(--rb-s-3) var(--rb-s-4);
    border: 0; background: none; color: inherit; text-align: left; text-decoration: none; font: var(--rb-t-body);
  }
  .row + :global(.row) { box-shadow: inset 0 1px 0 var(--rb-line-subtle); }
  a.row, button.row { cursor: pointer; transition: background-color var(--rb-dur-fast) var(--rb-ease); }
  a.row:active, button.row:active { background: var(--rb-surface-strong); }
  .row:focus-visible { outline: 2px solid var(--rb-focus); outline-offset: -2px; }
  .keep { white-space: nowrap; }
  .lead { flex: none; display: flex; align-items: center; }
  .text { flex: 1; min-width: 0; display: grid; gap: var(--rb-s-1); }
  .title { font: var(--rb-t-body-strong); overflow-wrap: break-word; }
  .meta { font: var(--rb-t-caption); color: var(--rb-ink-muted); overflow-wrap: break-word; }
  .below { display: flex; flex-wrap: wrap; gap: var(--rb-s-2); margin-top: var(--rb-s-1); }
  .trail { flex: none; font: var(--rb-t-caption); color: var(--rb-ink-muted); font-variant-numeric: tabular-nums; }
  .chev { flex: none; align-self: center; color: var(--rb-ink-muted); }
  @media (hover: hover) and (pointer: fine) { a.row:hover, button.row:hover { background: var(--rb-surface-strong); } }
  @media (prefers-reduced-motion: reduce) { .row { transition: none; } }
</style>
