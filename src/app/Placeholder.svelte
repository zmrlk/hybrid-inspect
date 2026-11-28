<script lang="ts">
  import Text from '../ui/Text.svelte';
  import type { ScreenRoute } from './router';

  let { route }: { route: ScreenRoute } = $props();
</script>

<Text as="h1" variant="title">{route.title}</Text>
<Text as="p" variant="body" tone="muted">Not in this demo</Text>
