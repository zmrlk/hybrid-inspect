<script lang="ts">
  import { Banner, Button } from '../../../ui';
  import { watchRecord } from './record.svelte';
  import { useAssignedCase } from './case.svelte';
  import { readStoredView } from '../approve/decision';
  import { s } from './strings';
  import Decision from './Decision.svelte';
  import { canonicalModel, latestPacks } from '../../../domain/packs/match';

  const state = useAssignedCase();
  const order = watchRecord(() => state.app.repo, 'workOrders', () => state.current?.workOrderId ?? null);
  const result = $derived(state.current?.decision ? readStoredView(state.app.repo, state.current, state.current.decision, order.current ?? undefined) : null);
  // A case without a decision may simply have no manufacturer pack for its model; that is said, not hidden.
  const unknownModel = $derived(state.current && !state.current.decision && !state.current.visitId
    ? state.app.repo.list('devicePacks').then(packs => {
      const model = state.current?.payload.device.model || state.current?.payload.card.equipment || '';
      return !!model.trim() && !latestPacks(packs).some(pack => canonicalModel(pack, model) !== undefined);
    }).catch(() => false)
    : Promise.resolve(false));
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
            session={state.app.session} connected={state.connected} storedReason={state.current.decision.warranty?.reason} />
        {/if}
      {:catch}
        <p role="alert">{s.caseRulesUnavailable}</p>
      {/await}
    {/key}
  {/key}
{:else if state.current}
  {#await unknownModel then unknown}
    {#if unknown}
      <section class="pending">
        <Banner kind="info" title={s.pendingNetwork} />
        <Button variant="primary" size="touch" block href="#/tech/messages">{s.openMessages}</Button>
        <div><Button variant="link" size="touch" href="#/tech/docs">{s.openDocs}</Button></div>
      </section>
    {:else}
      <p>{s.decisionPending}</p>
      <Button variant="link" size="touch" href={state.current.visitId ? '#/tech/case' : '#/tech/messages'}>{state.current.visitId ? s.backToCase : s.openMessages}</Button>
    {/if}
  {/await}
{:else}
  <p>{s.caseUnavailable}</p>
  <Button variant="link" size="touch" href="#/tech/today">{s.backToToday}</Button>
{/if}

<style>
  h1, .pending { max-width: 40rem; margin: var(--rb-s-4) auto; }
  .pending { display: grid; gap: var(--rb-s-4); }
  .visually-hidden { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
