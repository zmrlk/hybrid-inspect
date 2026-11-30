<script lang="ts">
  import { strings as s } from './strings';
  import { useApp } from '../../../app/context.svelte';
  import { Banner, Button } from '../../../ui';
  import { createVisitLoader } from './flow.svelte';
  import VisitForm from './VisitForm.svelte';

  const app = useApp();
  const loader = createVisitLoader(app);
</script>

{#key loader.result}
  {#await loader.result}
    <h1>{s.closeVisit}</h1>
    <p role="status">{s.loading}</p>
  {:then data}
    {#if data}
      <VisitForm {data} repo={app.repo} session={app.session} drafts={app.drafts} />
    {:else}
      <h1>{s.closeVisit}</h1>
      <Banner kind="attention" title={s.missingCase}>{s.approveHint}</Banner>
      <Button href="#/tech/today" size="touch">{s.viewVisits}</Button>
    {/if}
  {:catch}
    <h1>{s.closeVisit}</h1>
    <Banner kind="stop" title={s.loadError}>{s.connectionHint}</Banner>
    <Button onclick={loader.retry} size="touch">{s.retry}</Button>
  {/await}
{/key}
