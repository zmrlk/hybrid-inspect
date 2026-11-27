<script lang="ts">
  import type { Snippet } from 'svelte';
  import Screen from './Screen.svelte';

  let { path, children, pendingCaseCount = null }: {
    path: string;
    children: Snippet;
    pendingCaseCount?: number | null;
  } = $props();
</script>

<Screen {path} {pendingCaseCount}>{@render children()}</Screen>
