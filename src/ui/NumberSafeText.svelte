<script lang="ts">
  import { unbreakableParts } from './unbreakable';

  let { text }: { text: string } = $props();
</script>

{#each unbreakableParts(text) as part, i (i)}{#if part.keep}<span>{part.text}</span>{:else}{part.text}{/if}{/each}

<style>
  span { white-space: nowrap; }
</style>
