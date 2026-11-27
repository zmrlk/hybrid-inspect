<script lang="ts">
  import { useAssignedCase } from './case.svelte';
  import Decision from './Decision.svelte';

  const state = useAssignedCase();
</script>

<h1>Decision</h1>
{#if state.unavailable}
  <p role="alert">Case access unavailable</p>
{:else if state.current === undefined}
  <p role="status">Loading your cases…</p>
{:else if state.current?.decision}
  {#key state.app.repo}
    {#key JSON.stringify([state.current.id, state.current.decision.decidedAt, state.current.decision.kind])}
      <Decision repository={state.app.repo} record={state.current} decision={state.current.decision}
        session={state.app.session} connected={state.connected} />
    {/key}
  {/key}
{:else if state.current}
  <p>Decision pending</p>
  <a href="#/tech/case">Back to case</a>
{:else}
  <p>Case unavailable</p>
  <a href="#/tech/today">Back to today</a>
{/if}
