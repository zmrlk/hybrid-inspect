<script lang="ts">
  import type { Snippet } from 'svelte';

  let { as = 'span', id, variant, tone = 'default', mono = false, children }: {
    id?: string;
    as?: 'h1' | 'h2' | 'h3' | 'p' | 'span' | 'dt' | 'dd';
    variant: 'lead' | 'title' | 'eyebrow' | 'body' | 'caption';
    tone?: 'default' | 'muted';
    mono?: boolean;
    children: Snippet;
  } = $props();
</script>

<svelte:element this={as} {id} class="text {variant}" class:muted={tone === 'muted'} class:mono>{@render children()}</svelte:element>

<style>
  .text { margin: 0; color: inherit; overflow-wrap: anywhere; }
  .lead { font: var(--rb-t-lead); }
  .title { font: var(--rb-t-title); }
  .body { font: var(--rb-t-body); }
  .eyebrow, .caption { font: var(--rb-t-caption); }
  .eyebrow { text-transform: uppercase; }
  .eyebrow, .muted { color: var(--rb-ink-muted); }
  .mono { font-family: var(--rb-font-mono); font-variant-numeric: tabular-nums; }
</style>
