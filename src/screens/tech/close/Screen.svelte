<script lang="ts">
  import type { SharedCase } from '../../../domain';
  import { useApp } from '../../../app/context.svelte';
  import { Banner, Button } from '../../../ui';
  import { loadVisit } from './visit';
  import VisitForm from './VisitForm.svelte';

  const app = useApp();
  let revision = $state(0);
  // A second local tab may receive its shared case after its first read.
  $effect(() => {
    let previous: string | undefined;
    return app.repo.subscribeDoc('cases', app.activeCaseId, (record: SharedCase | null) => {
      const version = JSON.stringify(record);
      if (previous !== undefined && version !== previous) revision++;
      previous = version;
    });
  });
  const result = $derived.by(() => {
    void revision;
    return loadVisit(app.repo, app.activeCaseId, app.technicianId, app.session.membership.networkId);
  });
</script>

{#key result}
  {#await result}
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
    <Button onclick={() => revision++} size="touch">Try again</Button>
  {/await}
{/key}
