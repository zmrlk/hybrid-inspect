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
    compact?: boolean;
    lines?: 2;
    meta?: string;
    image?: { src: string; alt: string };
    trailingStrong?: boolean;
    href?: string;
    onclick?: (event: MouseEvent) => void;
    leading?: Snippet;
    trailing?: Snippet;
    below?: Snippet;
  };

  let { title, compact = false, lines, meta, image, trailingStrong = false, href, onclick, leading, trailing, below }: Props = $props();
  const interactive = $derived(Boolean(href || onclick));
</script>

{#snippet words(text: string)}{#each unbreakableParts(text) as part, i (i)}{#if part.keep}<span class="keep">{part.text}</span>{:else}{part.text}{/if}{/each}{/snippet}

{#snippet body()}
  {#if image}<img class="thumbnail" src={image.src} alt={image.alt} />{/if}
  {#if leading}<span class="lead">{@render leading()}</span>{/if}
  <span class="text">
    <span class="title" class:preview={lines === 2 && !/\p{Number}/u.test(title)}>{@render words(title)}</span>
    {#if meta}<span class="meta" class:preview={lines === 2 && !/\p{Number}/u.test(meta)}>{@render words(meta)}</span>{/if}
    {#if below}<span class="below">{@render below()}</span>{/if}
  </span>
  {#if trailing}<span class="trail" class:strong={trailingStrong}>{@render trailing()}</span>{/if}
  {#if interactive && !trailing}<span class="chev"><Icon name="chev" size={20} /></span>{/if}
{/snippet}

{#if href}
  <a class="row" class:compact {href} {onclick}>{@render body()}</a>
{:else if onclick}
  <button class="row" class:compact type="button" {onclick}>{@render body()}</button>
{:else}
  <div class="row" class:compact>{@render body()}</div>
{/if}

<style>
  .row {
    display: flex; align-items: flex-start; gap: var(--rb-s-3); width: 100%;
    min-height: var(--rb-hit); padding: var(--rb-s-3) var(--rb-s-4);
    border: 0; background: none; color: inherit; text-align: left; text-decoration: none; font: var(--rb-t-body);
  }
  .row + :global(.row:not(.compact)) { box-shadow: inset 0 1px 0 var(--rb-line-subtle); }
  .compact { box-sizing: border-box; align-items: center; padding: var(--rb-s-1) 0; }
  div.compact { min-height: var(--rb-s-6); }
  .compact .title { font: var(--rb-t-body); }
  .compact .trail { display: flex; }
  a.row, button.row { cursor: pointer; transition: background-color var(--rb-dur-fast) var(--rb-ease); }
  a.row:active, button.row:active { background: var(--rb-surface-strong); }
  .row:focus-visible { outline: 2px solid var(--rb-focus); outline-offset: -2px; }
  .keep { white-space: nowrap; }
  .lead { flex: none; display: flex; align-items: center; }
  .text { flex: 1; min-width: 0; display: grid; gap: var(--rb-s-1); }
  .title { font: var(--rb-t-body-strong); overflow-wrap: break-word; }
  .meta { font: var(--rb-t-caption); color: var(--rb-ink-muted); overflow-wrap: break-word; }
  .preview { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; }
  .below { display: flex; flex-wrap: wrap; gap: var(--rb-s-2); margin-top: var(--rb-s-1); }
  .trail { flex: none; font: var(--rb-t-caption); color: var(--rb-ink-muted); font-variant-numeric: tabular-nums; }
  .thumbnail { flex: none; width: var(--rb-s-7); height: var(--rb-visit-thumb-h); object-fit: cover; border-radius: var(--rb-r-sm); }
  .trail.strong { color: var(--rb-ink); font: var(--rb-t-body-strong); font-weight: 600; font-variant-numeric: tabular-nums; }
  .chev { flex: none; align-self: center; color: var(--rb-ink-muted); }
  @media (hover: hover) and (pointer: fine) { a.row:hover, button.row:hover { background: var(--rb-surface-strong); } }
  @media (prefers-reduced-motion: reduce) { .row { transition: none; } }
</style>
