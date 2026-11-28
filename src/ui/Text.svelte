<script lang="ts">
  import type { Snippet } from 'svelte';

  let { as = 'span', id, variant, tone = 'default', mono = false, children }: {
    id?: string;
    as?: 'h1' | 'h2' | 'h3' | 'p' | 'span' | 'dt' | 'dd' | 'strong';
    variant: 'bodyStrong' | 'lead' | 'hero' | 'display' | 'title' | 'eyebrow' | 'body' | 'caption';
    tone?: 'default' | 'muted' | 'stop' | 'attention' | 'success';
    mono?: boolean;
    children: Snippet;
  } = $props();
</script>

<svelte:element this={as} {id} class="text {variant} {tone}" class:mono>{@render children()}</svelte:element>

<style>
  .text { margin: 0; color: inherit; overflow-wrap: anywhere; }
  .lead { font: var(--rb-t-lead); }
  .hero { font: var(--rb-t-hero); letter-spacing: -.03em; }
  @media (max-width: 760px) { .hero { font: var(--rb-t-display); } }
  .display { font: var(--rb-t-display); letter-spacing: -.025em; }
  .title { font: var(--rb-t-title); }
  .bodyStrong { font: var(--rb-t-body-strong); }
  .body { font: var(--rb-t-body); }
  .eyebrow, .caption { font: var(--rb-t-caption); }
  .eyebrow { text-transform: uppercase; }
  .eyebrow, .muted { color: var(--rb-ink-muted); }
  .stop { color: var(--rb-stop); }
  .attention { color: var(--rb-warn); }
  .success { color: var(--rb-ok); }
  .mono { font-family: var(--rb-font-mono); font-variant-numeric: tabular-nums; }
</style>
