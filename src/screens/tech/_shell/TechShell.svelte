<script lang="ts">
  import type { Snippet } from 'svelte';
  import { useApp } from '../../../app/context.svelte';
  import Screen from './Screen.svelte';

  let { path, children }: { path: string; children: Snippet } = $props();
  const app = useApp();
</script>

<Screen {path} pendingCaseCount={app.pendingCaseCount}>{@render children()}</Screen>
