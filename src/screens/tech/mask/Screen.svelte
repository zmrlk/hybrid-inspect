<script lang="ts">
  import { useApp } from '../../../app/context.svelte';
  import CaseMasks from './CaseMasks.svelte';

  const app = useApp();
</script>

{#key app.activeCaseId}
  <CaseMasks caseId={app.activeCaseId} store={app.drafts} />
{/key}
