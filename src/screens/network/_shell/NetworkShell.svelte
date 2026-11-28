<script lang="ts">
  import type { ComponentProps } from 'svelte';
  import Screen from './Screen.svelte';

  let props: ComponentProps<typeof Screen> = $props();
</script>

<Screen {...props} />
