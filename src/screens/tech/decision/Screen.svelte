<script lang="ts">
  import { Button } from '../../../ui';
  import { watchRecord } from './record.svelte';
  import { useAssignedCase } from './case.svelte';
  import { readStoredView } from '../approve/decision';
  import { s } from './strings';
  import Decision from './Decision.svelte';
  import ProposalPanel from './proposal/ProposalPanel.svelte';

  const state = useAssignedCase();
  const order = watchRecord(() => state.app.repo, 'workOrders', () => state.current?.workOrderId ?? null);
  const result = $derived(state.current?.decision ? readStoredView(state.app.repo, state.current, state.current.decision, order.current ?? undefined) : null);
</script>

<h1 class:visually-hidden={!!state.current?.decision && !state.unavailable}>{s.decision}</h1>
{#if state.unavailable}
  <p role="alert">{s.caseAccessUnavailable}</p>
{:else if state.current === undefined}
  <p role="status">{s.loadingCases}</p>
{:else if state.current?.decision}
  {#key state.app.repo}
    {#key JSON.stringify([state.current.id, state.current.decision.decidedAt, state.current.decision.kind, state.connected])}
      {#await result}
        <p role="status">{s.checkingCaseRules}</p>
      {:then view}
        {#if view}
          <Decision repository={state.app.repo} record={{ ...state.current, decision: view.decision }} decision={view.decision} ruleCitations={view.citations}
            session={state.app.session} connected={state.connected} />
          <ProposalPanel decision={view.decision} storedReason={state.current.decision.warranty?.reason} />
        {/if}
      {:catch}
        <p role="alert">{s.caseRulesUnavailable}</p>
      {/await}
    {/key}
  {/key}
{:else if state.current}
  <p>{s.decisionPending}</p>
  <Button variant="link" size="touch" href="#/tech/case">{s.backToCase}</Button>
{:else}
  <p>{s.caseUnavailable}</p>
  <Button variant="link" size="touch" href="#/tech/today">{s.backToToday}</Button>
{/if}

<style>
  .visually-hidden { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
