<script lang="ts">
  import { useApp } from '../../../app/context.svelte';
  import Capture from './Capture.svelte';

  const app = useApp();
</script>

{#key app.activeCaseId}
  <Capture caseId={app.activeCaseId} store={app.drafts} />
{/key}
