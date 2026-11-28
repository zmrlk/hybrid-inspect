<script lang="ts">
  import type { Snippet } from 'svelte';
  let { children }: { children: Snippet } = $props();
</script>

<div class="divider">{@render children()}</div>

<style>
  .divider { display: grid; place-items: center; min-height: var(--rb-s-7); border-block: 2px dashed var(--rb-line-strong); background: var(--rb-bg); color: var(--rb-ink-muted); font: var(--rb-t-caption); font-weight: 600; }
</style>
