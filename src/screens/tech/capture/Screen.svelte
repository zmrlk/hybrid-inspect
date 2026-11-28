<script lang="ts">
  import { useApp } from '../../../app/context.svelte';
  import Capture from './Capture.svelte';

  const app = useApp();
</script>

{#key app.repo}
  {#key app.activeCaseId}
    <Capture caseId={app.activeCaseId} store={app.drafts} repo={app.repo} />
  {/key}
{/key}
