<script lang="ts">
  import type { Snippet } from 'svelte';

  let { label, children }: { label: string; children: Snippet } = $props();
</script>

<details>
  <summary>{label}</summary>
  {@render children()}
</details>

<style>
  summary { width: fit-content; align-content: center; min-height: var(--rb-hit); padding-inline: var(--rb-s-3); border-radius: var(--rb-r-sm); font: var(--rb-t-body-strong); cursor: pointer; }
  summary:active { background: var(--rb-surface-strong); }
  summary:focus-visible { outline: 2px solid var(--rb-focus); outline-offset: 2px; }
  @media (prefers-reduced-motion: no-preference) { summary { transition: background-color var(--rb-dur-fast) var(--rb-ease); } }
</style>
