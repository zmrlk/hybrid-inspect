<script lang="ts">
  import { formatDuration } from '../../../lib/components/aiSource';
  import { onDestroy } from 'svelte';
  import type { Message, VisitOutcome } from '../../../domain';
  import { caseCode } from '../../../lib/format/caseCode';
  import { NumberSafeText, Text, Badge, Button, Card, CaseCard, CheckItem, CitationCard, ListRow, LockedSteps, SegmentedControl, Tabs, VerdictCard } from '../../../ui';
  import { useDecision, type DecisionInput } from './controller.svelte';
  import { allOutcomeOptions, outcomeLabels, progress, repairOutcomes } from './presentation';
  import StopHandoff from './StopHandoff.svelte';
  import StopEvidence from './StopEvidence.svelte';
  import Citation from './Citation.svelte';
  import { MANUAL_NOT_ATTACHED, readStopCitations } from '../approve/decision';

  const props: DecisionInput = $props();
  const model = useDecision(() => props);
  const decision = $derived(props.decision);
  const payload = $derived(props.record.payload);
  const serial = $derived(payload.device.serialNumber ?? payload.card.serialNumber ?? '');
  const equipment = $derived(payload.card.equipment || payload.device.model || 'Device');
  const time = $derived(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })
    .format(new Date(model.visit?.plannedStart ?? props.record.createdAt)));
  const stopCitations = $derived(model.halted ? readStopCitations(props.repository, props.record, decision) : null);
  const warranty = $derived(decision.warranty);
  const manualNotice = $derived(!model.halted && decision.summary.startsWith(MANUAL_NOT_ATTACHED)
    ? decision.summary.slice(0, decision.summary.indexOf('. ') + 1) : null);
  const tone = $derived(model.halted ? 'stop' : model.repair && !model.reason ? 'success' : 'attention');
  const showAction = $derived(model.repair && !model.loading && !model.reason && model.action && model.manual);
  const stopLabel = $derived(['STOP', ...model.stopRules.map(rule =>
    rule.displayCode?.trim() ? 'Rule ' + rule.displayCode.trim() : rule.title)].join(' · '));
  const label = $derived(model.halted ? stopLabel.toUpperCase()
    : showAction ? 'FIX ON SITE · ' + warranty.status.replaceAll('_', ' ').toUpperCase() : model.title);
  const title = $derived(model.halted ? (decision.kind === 'stop' && model.safety[0] || 'Stop work on site')
    : showAction && model.action ? model.action.title : model.repair ? model.reason ?? 'Checking repair conditions…' : decision.summary);
  const detail = $derived(decision.origin === 'in_cloud' || decision.origin === 'on_device'
    ? formatDuration(decision.ms) + ' · ' + Math.round(decision.bytesSent / 1000) + ' KB' : undefined);
  const tabs = ['Steps', 'Manual', 'Log', 'Chat'];
  let activeTab = $state('Steps');
  let lastMessage = $state.raw<Message | null>(null);
  $effect(() => {
    lastMessage = null;
    if (activeTab !== 'Chat' || !model.repair) return;
    return props.repository.subscribe('messages', { caseId: props.record.id }, messages => {
      lastMessage = messages.reduce<Message | null>((latest, message) =>
        !latest || Date.parse(message.at) > Date.parse(latest.at) ? message : latest, null);
    });
  });
  let choice = $state<VisitOutcome | null>(null);
  const selected = $derived(choice ?? model.visit?.outcome ?? 'fixed');
  const options = $derived(model.repair
    ? allOutcomeOptions.filter(o => repairOutcomes.includes(o.value) || o.value === model.visit?.outcome)
    : allOutcomeOptions);
  let mounted = true;
  onDestroy(() => { mounted = false; });

  async function save() {
    const outcome = selected;
    const saved = await model.saveOutcome(outcome);
    if (saved && mounted && (outcome === 'fixed' || outcome === 'parts_needed')) location.hash = '/tech/close';
  }
</script>

<article aria-label="Decision">
  <header class="top">
    <Button variant="link" size="touch" href="#/tech/approve" icon="back">Leaves</Button>
    <Badge origin={decision.origin} {detail} />
  </header>
  <CaseCard caseId={caseCode(props.record)} {time} model={equipment} {serial} steps={progress} {tone} />
  <div role={model.halted ? 'alert' : undefined}>
    <VerdictCard {label} {title} {tone} code={model.halted ? '0 STEPS' : showAction ? model.action?.displayCode?.trim() : undefined}
      detail={model.halted ? (decision.kind === 'stop' ? decision.summary : 'A stop rule applies to this case.') : undefined} />
  </div>

  {#if manualNotice}<p role="status">{manualNotice}</p>{/if}

  {#if !props.connected || decision.origin === 'on_device' && !model.steps.length}
    <p role="status">{props.connected ? 'Offline decision' : 'Reconnect to confirm conditions.'}</p>
  {/if}

  {#snippet citations(items = decision.docAnswer.citations)}
    {#each items as citation}
      <Citation {citation} title={model.manual?.id === citation.docId ? model.manual.title : citation.source === 'library' ? 'Manufacturer document' : 'External source'} />
    {/each}
  {/snippet}

  {#snippet parts()}
    {#each decision.partsAvailability as part}
      <p>{part.name} · <NumberSafeText text={part.partNumber} /> · Van · {part.inVan} · Warehouse · {part.inWarehouse}</p>
    {/each}
  {/snippet}

  {#snippet terms()}
    {#if warranty.quote}
      <CitationCard title="Warranty terms" page={warranty.pdfPage ?? '—'} quote={warranty.quote} />
    {/if}
    <p>{warranty.reason}</p>
  {/snippet}

  {#if model.halted}
    {#each decision.kind === 'stop' ? model.safety.slice(1) : model.safety as item}<p>{item}</p>{/each}
    <StopHandoff repository={props.repository} record={props.record} connected={props.connected} manufacturer={model.manufacturer} />
    {#await stopCitations then items}
      {@render citations(items ?? [])}
    {/await}
    <StopEvidence repository={props.repository} record={props.record} />
    {#each decision.partsAvailability as part}
      <ListRow compact title={part.name} meta={part.partNumber}>
        {#snippet trailing()}<Badge>Van {part.inVan} · Warehouse {part.inWarehouse}</Badge>{/snippet}
      </ListRow>
    {/each}
  {:else if model.repair}
    <Tabs label="Case details" {tabs} bind:active={activeTab}>
      {#snippet panel(tab)}
        <div class="stack">
          {#if tab === 'Steps'}
            {#if showAction && model.action && model.manual}
              <Citation citation={model.action.source} title={model.manual.title} />
              <Text as="h2" variant="eyebrow">Safety checks</Text>
              {#each model.safety as item (item)}
                <CheckItem label={item} checked={model.checked.includes(item)} disabled={!model.mayConfirm} onchange={(value) => model.checkSafety(item, value)} />
              {:else}
                <Button size="touch" disabled={!model.mayConfirm} onclick={model.confirm}>Confirm conditions and view steps</Button>
              {/each}
            {/if}
            <LockedSteps label="Repair steps" locked={!model.steps.length}
              progress={Math.min(model.completedSteps + 1, model.steps.length) + ' of ' + model.steps.length}>
              {#if !model.steps.length && showAction && model.action}
                <Text variant="caption" tone="muted">{model.action.steps.length} {model.action.steps.length === 1 ? 'step' : 'steps'}</Text>
              {/if}
              {#each model.steps as step, i}
                <CheckItem label={step} number={i + 1} checked={i < model.completedSteps} disabled={i > model.completedSteps}
                  onchange={(value) => model.checkStep(i, value)} />
              {/each}
            </LockedSteps>
          {:else if tab === 'Manual'}
            {@render terms()}
            {@render parts()}
          {:else if tab === 'Log'}
            <Button variant="link" size="touch" href="#/tech/device">Open Laptop →</Button>
          {:else}
            <Card label="Chat">
              {#if lastMessage}
                <p><strong>{lastMessage.from.id === props.record.technicianId ? 'You' : 'Support'}</strong> <NumberSafeText text={lastMessage.text} /></p>
              {/if}
              <Button variant="link" size="touch" href="#/tech/messages">Reply →</Button>
            </Card>
          {/if}
        </div>
      {/snippet}
    </Tabs>
  {:else}
    {#each model.safety as item}<p>{item}</p>{/each}
    {#each decision.missingEvidence as item}<p>{item.replaceAll('_', ' ')}</p>{/each}
    {@render citations()}
    {@render terms()}
    {@render parts()}
  {/if}

  {#if !model.halted && (model.canSave || model.visit?.outcome)}
    <Card label="Outcome">
      <div class="stack">
        <div class="pair"><Text as="h2" variant="eyebrow">Outcome</Text>
          {#if decision.partsAvailability[0]}
            {@const part = decision.partsAvailability[0]}
            <Badge tone={part.inVan > 0 ? 'success' : 'attention'}>Van: {part.inVan} · {part.partNumber}</Badge>
          {/if}
        </div>
        {#if model.canSave}
          <SegmentedControl label="Visit outcome" {options} value={selected}
            onchange={(value) => { choice = value; }} />
        {:else if model.visit?.outcome}
          <p>{outcomeLabels[model.visit.outcome]}</p>
        {/if}
      </div>
    </Card>
    {#if model.canSave}
      <Button variant="primary" size="touch" block disabled={model.saving} onclick={save}>Save: {selected === 'fixed' ? 'Fixed on first visit' : outcomeLabels[selected]}</Button>
    {/if}
    {#if model.feedback}<p role="status">{model.feedback}</p>{/if}
  {/if}

  {#if model.requestState === 'sent'}
    <p role="status">Review requested</p>
  {:else}
    <Button variant={model.halted ? 'primary' : 'link'} size="touch" block disabled={!model.canAsk || model.requestState === 'sending'}
      onclick={model.askNetwork}>{model.halted ? 'Send STOP claim' : 'Ask network'}</Button>
    {#if model.requestState === 'error'}<p role="alert">The request could not be sent. Try again.</p>{/if}
  {/if}
  {#if model.halted && props.session.can('message.send')}
    <Button variant="link" size="touch" block href="#/tech/messages">Ask network</Button>
  {/if}
</article>

<style>
  article, .stack { display: grid; gap: var(--rb-s-3); min-width: 0; }
  article { max-width: 40rem; margin-inline: auto; overflow-wrap: anywhere; }
  .top, .pair { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: var(--rb-s-2); }
  p { margin: 0; }
</style>
