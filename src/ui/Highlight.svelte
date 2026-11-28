<script lang="ts">
  import type { Snippet } from 'svelte';
  let { children }: { children: Snippet } = $props();
</script>

<mark>{@render children()}</mark>

<style>
  mark { padding-inline: var(--rb-s-3); border-radius: var(--rb-r-sm); background: var(--rb-redact); color: var(--rb-on-redact); font: inherit; box-decoration-break: clone; }
</style>
