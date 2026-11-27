<script lang="ts">
  import { useApp } from '../../../app/context.svelte';
  import PhotoCheck from './PhotoCheck.svelte';

  const app = useApp();
</script>

{#key app.repo}
  {#key app.activeCaseId}
    <PhotoCheck repository={app.repo} store={app.drafts} caseId={app.activeCaseId} />
  {/key}
{/key}
