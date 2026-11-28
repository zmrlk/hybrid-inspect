<script lang="ts">
  import { unbreakableParts } from './unbreakable';

  let { text }: { text: string } = $props();
</script>

{#each unbreakableParts(text) as part, i (i)}<span class:keep={part.keep}>{part.text}</span>{/each}

<style>
  span { overflow-wrap: anywhere; }
  .keep { white-space: nowrap; }
</style>
