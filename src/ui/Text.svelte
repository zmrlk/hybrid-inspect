<script lang="ts">
  import type { Snippet } from 'svelte';

  let { as = 'span', variant, tone = 'default', mono = false, children }: {
    as?: 'h1' | 'h2' | 'h3' | 'p' | 'span' | 'dt' | 'dd';
    variant: 'title' | 'eyebrow' | 'body' | 'caption';
    tone?: 'default' | 'muted';
    mono?: boolean;
    children: Snippet;
  } = $props();
</script>

<svelte:element this={as} class="text {variant}" class:muted={tone === 'muted'} class:mono>{@render children()}</svelte:element>

<style>
  .text { margin: 0; color: inherit; overflow-wrap: anywhere; }
  .title { font: var(--rb-t-title); }
  .body { font: var(--rb-t-body); }
  .eyebrow, .caption { font: var(--rb-t-caption); }
  .eyebrow { text-transform: uppercase; }
  .eyebrow, .muted { color: var(--rb-ink-muted); }
  .mono { font-family: var(--rb-font-mono); font-variant-numeric: tabular-nums; }
</style>
