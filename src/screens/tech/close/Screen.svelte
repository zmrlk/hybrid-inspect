<script lang="ts">
  import { useApp } from '../../../app/context.svelte';
  import { Banner, Button } from '../../../ui';
  import { createVisitLoader } from './flow.svelte';
  import VisitForm from './VisitForm.svelte';

  const app = useApp();
  const loader = createVisitLoader(app);
</script>

{#key loader.result}
  {#await loader.result}
    <h1>Close visit</h1>
    <p role="status">Loading visit…</p>
  {:then data}
    {#if data}
      <VisitForm {data} repo={app.repo} session={app.session} drafts={app.drafts} />
    {:else}
      <h1>Close visit</h1>
      <Banner kind="attention" title="No approved case for this visit">Open an assigned case and approve its service card to continue.</Banner>
      <Button href="#/tech/today" size="touch">View visits</Button>
    {/if}
  {:catch}
    <h1>Close visit</h1>
    <Banner kind="stop" title="Could not load this visit">Check your connection and try again.</Banner>
    <Button onclick={loader.retry} size="touch">Try again</Button>
  {/await}
{/key}
