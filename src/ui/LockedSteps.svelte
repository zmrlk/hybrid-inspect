<script lang="ts">
  import type { Snippet } from 'svelte';
  import Badge from './Badge.svelte';
  let { label = 'Repair steps', locked, progress, children }: {
    label?: string; locked: boolean; progress?: string; children: Snippet;
  } = $props();
</script>

<fieldset disabled={locked} aria-label={label}>
  <div class="head"><strong>{label}</strong>
    {#if locked}<Badge>Locked</Badge>{:else if progress}<Badge tone="success">{progress}</Badge>{/if}
  </div>
  {@render children()}
</fieldset>

<style>
  fieldset { min-width: 0; margin: 0; display: grid; gap: var(--rb-s-2); border: 1px solid var(--rb-line-strong); border-radius: var(--rb-r-lg); padding: var(--rb-s-4); background: var(--rb-bg); color: var(--rb-ink); }
  .head { display: flex; justify-content: space-between; align-items: center; font: var(--rb-t-caption); }
</style>
