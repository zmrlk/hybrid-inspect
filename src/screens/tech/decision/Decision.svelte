<script lang="ts">
  import { Badge } from '../../../ui';
  import { VISIT_OUTCOMES, type VisitOutcome } from '../../../domain';
  import { useDecision, type DecisionInput } from './controller.svelte';
  import Citation from './Citation.svelte';

  const props: DecisionInput = $props();
  const model = useDecision(() => props);
  let selected = $state<VisitOutcome | null>(null);
</script>

<article>
  <h2>{model.title}</h2>
  <p>{props.record.payload.card.equipment}</p>
  <Badge origin={props.decision.origin} />
  {#if !props.connected || props.decision.origin === 'on_device' && !model.steps.length}
    <p role="status">{props.connected ? 'Offline decision' : 'Reconnect to confirm conditions.'}</p>
  {/if}
  {#if model.halted}
    <p role="alert">{props.decision.kind === 'fix_on_site' ? 'A stop rule applies to this case.' : props.decision.summary}</p>
  {:else if !model.repair}
    <p>{props.decision.summary}</p>
  {/if}
  {#each model.safety as item}<p>{item}</p>{/each}
  {#if model.repair}
    {#if model.loading}<p>Checking repair conditions…</p>
    {:else if model.reason}<p>Repair steps locked</p><p>{model.reason}</p>
    {:else if model.action && model.manual}
      <h3>{model.action.title}</h3>
      <p>Authorization valid · Approved by network engineer</p>
      <Citation citation={model.action.source} title={model.manual.title} />
      {#if model.steps.length}
        <h3>Approved steps</h3><ol>{#each model.steps as step}<li>{step}</li>{/each}</ol>
      {:else}
        <button disabled={!model.mayConfirm} onclick={model.confirm}>Confirm conditions and view steps</button>
      {/if}
    {/if}
  {:else}
    {#each props.decision.missingEvidence as item}<p>{item.replaceAll('_', ' ')}</p>{/each}
    {#each props.decision.docAnswer.citations as citation}
      <Citation {citation} title={model.manual?.id === citation.docId && model.manual ? model.manual.title : citation.source === 'library' ? 'Manufacturer document' : 'External source'} />
    {/each}
  {/if}
  {#if model.requestState === 'sent'}<p role="status">Review requested</p>
  {:else}
    <button disabled={!model.canAsk || model.requestState === 'sending'} onclick={model.askNetwork}>Ask the service network</button>
    {#if model.requestState === 'error'}<p role="alert">The request could not be sent. Try again.</p>{/if}
  {/if}
  <h3>Warranty</h3><p>{props.decision.warranty.reason}</p>
  <p>{props.decision.warranty.status.replaceAll('_', ' ').toLowerCase()}</p>
  {#if props.decision.warranty.quote}<blockquote>{props.decision.warranty.quote} · PDF page {props.decision.warranty.pdfPage ?? 'unknown'}</blockquote>{/if}
  <h3>Parts availability</h3>
  {#each props.decision.partsAvailability as part}<p>{part.name} ({part.partNumber}) · Van · {part.inVan} · Warehouse · {part.inWarehouse}</p>{:else}<p>No parts listed.</p>{/each}
  {#if model.visit?.outcome}<p>{model.visit.outcome.replaceAll('_', ' ')}</p>{/if}
  {#if model.canSave}
    <label>Visit outcome <select bind:value={selected}><option value={null}>Select outcome</option>
      {#each VISIT_OUTCOMES as outcome}<option value={outcome}>{outcome.replaceAll('_', ' ')}</option>{/each}
    </select></label>
    <button disabled={!selected || model.saving} onclick={() => selected && model.saveOutcome(selected)}>Save visit outcome</button>
  {/if}
  {#if model.feedback}<p role="status">{model.feedback}</p>{/if}
</article>
