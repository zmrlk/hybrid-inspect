<script lang="ts">
  import { Button } from '../../../ui';
  import { useAssignedCase } from './case.svelte';
  import { readStoredView } from '../approve/decision';
  import Decision from './Decision.svelte';

  const state = useAssignedCase();
  const result = $derived(state.current?.decision ? readStoredView(state.app.repo, state.current, state.current.decision) : null);
</script>

<h1 class:visually-hidden={!!state.current?.decision && !state.unavailable}>Decision</h1>
{#if state.unavailable}
  <p role="alert">Case access unavailable</p>
{:else if state.current === undefined}
  <p role="status">Loading your cases…</p>
{:else if state.current?.decision}
  {#key state.app.repo}
    {#key JSON.stringify([state.current.id, state.current.decision.decidedAt, state.current.decision.kind])}
      {#await result}
        <p role="status">Checking case rules…</p>
      {:then view}
        {#if view}
          <Decision repository={state.app.repo} record={{ ...state.current, decision: view.decision }} decision={view.decision} ruleCitations={view.citations}
            session={state.app.session} connected={state.connected} />
        {/if}
      {:catch}
        <p role="alert">Case rules unavailable</p>
      {/await}
    {/key}
  {/key}
{:else if state.current}
  <p>Decision pending</p>
  <Button variant="link" size="touch" href="#/tech/case">Back to case</Button>
{:else}
  <p>Case unavailable</p>
  <Button variant="link" size="touch" href="#/tech/today">Back to today</Button>
{/if}

<style>
  .visually-hidden { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
