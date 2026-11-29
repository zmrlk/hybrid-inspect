<script lang="ts">
  import Text from '../ui/Text.svelte';
  import type { ScreenRoute } from './router';
  import { routeTitle, t } from '../lib/i18n/index.svelte';

  let { route }: { route: ScreenRoute } = $props();
</script>

<Text as="h1" variant="title">{routeTitle(route)}</Text>
<Text as="p" variant="body" tone="muted">{t('app.notInDemo')}</Text>
