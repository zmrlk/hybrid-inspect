<script lang="ts">
  import { t } from '../../../lib/i18n/index.svelte';
  import { s } from './strings';
  import { formatDuration } from '../../../lib/components/aiSource';
  import { onDestroy } from 'svelte';
  import type { DocCitation, Message, VisitOutcome } from '../../../domain';
  import { caseCode } from '../../../lib/format/caseCode';
  import { NumberSafeText, Text, Badge, Button, Card, CaseCard, CheckItem, CitationCard, LockedSteps, SegmentedControl, Tabs, VerdictCard } from '../../../ui';
  import { useDecision, type DecisionInput } from './controller.svelte';
  import { allOutcomeOptions, evidenceLabel, outcomeLabels, progress, repairOutcomes } from './presentation';
  import StopHandoff from './StopHandoff.svelte';
  import StopEvidence from './StopEvidence.svelte';
  import Citation from './Citation.svelte';
  import ProposalPanel from './proposal/ProposalPanel.svelte';
  import { MANUAL_NOT_ATTACHED } from '../approve/decision';
  import { isJury } from '../../start/jury';

  const props: DecisionInput & { ruleCitations?: Promise<DocCitation[]>; storedReason?: string } = $props();
  const model = useDecision(() => props);
  const decision = $derived(props.decision);
  const payload = $derived(props.record.payload);
  const serial = $derived(payload.device.serialNumber ?? payload.card.serialNumber ?? '');
  const equipment = $derived(payload.card.equipment || payload.device.model || s.deviceFallback);
  const time = $derived(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })
    .format(new Date(model.visit?.plannedStart ?? props.record.createdAt)));
  const warranty = $derived(decision.warranty);
  const manualNotice = $derived(!model.halted && decision.summary.startsWith(MANUAL_NOT_ATTACHED)
    ? decision.summary.slice(0, decision.summary.indexOf('. ') + 1) : null);
  const tone = $derived(model.halted ? 'stop' : model.repair && !model.reason ? 'success' : 'attention');
  const showAction = $derived(model.repair && !model.loading && !model.reason && model.action && model.manual);
  const stopLabel = $derived(['STOP', ...model.stopRules.map(rule =>
    rule.displayCode?.trim() ? s.ruleCode(rule.displayCode.trim()) : rule.title)].join(' · '));
  const label = $derived(model.halted ? stopLabel.toUpperCase()
    : showAction ? s.repairLabel(warranty.status.replaceAll('_', ' ').toUpperCase()) : model.title);
  const title = $derived(model.halted ? s.stopHeading
    : showAction && model.action ? model.action.title : model.repair ? model.reason ?? s.checkingConditions : decision.summary);
  const detail = $derived(decision.origin === 'in_cloud' || decision.origin === 'on_device'
    ? formatDuration(decision.ms) + ' · ' + Math.round(decision.bytesSent / 1000) + ' KB' : undefined);
  const tabs = $derived([s.tabSteps, s.tabManual, s.tabLog, s.tabChat]);
  let activeTab = $state(s.tabSteps);
  $effect(() => { if (!tabs.includes(activeTab)) activeTab = tabs[0]; });
  let lastMessage = $state.raw<Message | null>(null);
  $effect(() => {
    lastMessage = null;
    if (activeTab !== s.tabChat || !model.repair) return;
    return props.repository.subscribe('messages', { caseId: props.record.id }, messages => {
      lastMessage = messages.reduce<Message | null>((latest, message) =>
        !latest || Date.parse(message.at) > Date.parse(latest.at) ? message : latest, null);
    });
  });
  let choice = $state<VisitOutcome | null>(null);
  const selected = $derived(choice ?? model.visit?.outcome ?? 'fixed');
  const options = $derived(model.repair
    ? allOutcomeOptions().filter(o => repairOutcomes.includes(o.value) || o.value === model.visit?.outcome)
    : allOutcomeOptions());
  let mounted = true;
  onDestroy(() => { mounted = false; });

  async function save() {
    const outcome = selected;
    const saved = await model.saveOutcome(outcome);
    if (saved && mounted && (outcome === 'fixed' || outcome === 'parts_needed')) location.hash = '/tech/close';
  }
</script>

<article aria-label={s.decision}>
  <header class="top">
    <Button variant="link" size="touch" href="#/tech/approve" icon="back">{t('case.step.leaves')}</Button>
    {#if isJury()}<Button variant="link" size="touch" href="#/">{t('app.start')}</Button>{/if}
    <Badge origin={decision.origin} {detail} />
  </header>
  <CaseCard caseId={caseCode(props.record)} {time} model={equipment} {serial} steps={progress()} {tone} />
  <Button variant="link" size="touch" href="#/tech/docs" icon="doc">{t('route./tech/docs')}</Button>
  <div role={model.halted ? 'alert' : undefined}>
    <VerdictCard {label} {title} {tone} code={model.halted ? s.zeroSteps : showAction ? model.action?.displayCode?.trim() : undefined}
      detail={model.halted ? decision.summary : undefined} />
  </div>

  {#if manualNotice}<p role="status">{manualNotice}</p>{/if}

  {#if !props.connected || decision.origin === 'on_device' && !model.steps.length}
    <p role="status">{props.connected ? s.offlineDecision : s.reconnect}</p>
  {/if}

  {#snippet citations(items = decision.docAnswer.citations)}
    {#each items as citation}
      <Citation {citation} title={model.manual?.id === citation.docId ? model.manual.title : citation.source === 'library' ? s.manufacturerDocument : s.externalSource} />
    {/each}
  {/snippet}

  {#snippet parts()}
    {#each decision.partsAvailability as part}
      <p>{part.name} · <NumberSafeText text={part.partNumber} /> · {s.stock(part.inVan, part.inWarehouse)}</p>
    {/each}
  {/snippet}

  {#snippet terms()}
    {#if warranty.quote}
      <CitationCard title={s.warrantyTerms} page={warranty.pdfPage ?? '—'} quote={warranty.quote} />
    {/if}
    <p>{warranty.reason}</p>
  {/snippet}

  {#if model.halted}
    <StopHandoff repository={props.repository} record={props.record} connected={props.connected} manufacturer={model.manufacturer} />
    {#await props.ruleCitations then items}
      {@render citations(items ?? [])}
    {/await}
    <StopEvidence repository={props.repository} record={props.record} />
  {:else if model.repair}
    <Tabs label={s.caseDetails} {tabs} bind:active={activeTab}>
      {#snippet panel(tab)}
        <div class="stack">
          {#if tab === s.tabSteps}
            {#if showAction && model.action && model.manual}
              <Citation citation={model.action.source} title={model.manual.title} />
              <Text as="h2" variant="eyebrow">{s.safetyChecks}</Text>
              {#each model.safety as item (item)}
                <CheckItem label={item} checked={model.checked.includes(item)} disabled={!model.mayConfirm} onchange={(value) => model.checkSafety(item, value)} />
              {:else}
                <Button size="touch" disabled={!model.mayConfirm} onclick={model.confirm}>{s.confirmConditions}</Button>
              {/each}
            {/if}
            <LockedSteps label={s.repairSteps} locked={!model.steps.length}
              progress={s.progress(Math.min(model.completedSteps + 1, model.steps.length), model.steps.length)}>
              {#if !model.steps.length && showAction && model.action}
                <Text variant="caption" tone="muted">{s.stepCount(model.action.steps.length)}</Text>
              {/if}
              {#each model.steps as step, i}
                <CheckItem label={step} number={i + 1} checked={i < model.completedSteps} disabled={i > model.completedSteps}
                  onchange={(value) => model.checkStep(i, value)} />
              {/each}
            </LockedSteps>
          {:else if tab === s.tabManual}
            {@render terms()}
            {@render parts()}
          {:else if tab === s.tabLog}
            <Button variant="link" size="touch" href="#/tech/device">{s.openLaptop}</Button>
          {:else}
            <Card label={s.tabChat}>
              {#if lastMessage}
                <p><strong>{lastMessage.from.id === props.record.technicianId ? s.senderYou : s.senderSupport}</strong> <NumberSafeText text={lastMessage.text} /></p>
              {/if}
              <Button variant="link" size="touch" href="#/tech/messages">{s.reply}</Button>
            </Card>
          {/if}
        </div>
      {/snippet}
    </Tabs>
  {:else}
    {#each model.safety as item}<p>{item}</p>{/each}
    {#each decision.missingEvidence as item}<p>{evidenceLabel(item)}</p>{/each}
    {@render citations()}
    {@render terms()}
    {@render parts()}
  {/if}

  {#if !model.halted && (model.canSave || model.visit?.outcome)}
    <Card label={s.outcome}>
      <div class="stack">
        <div class="pair"><Text as="h2" variant="eyebrow">{s.outcome}</Text>
          {#if decision.partsAvailability[0]}
            {@const part = decision.partsAvailability[0]}
            <Badge tone={part.inVan > 0 ? 'success' : 'attention'}>{s.vanStock(part.inVan)} · {part.partNumber}</Badge>
          {/if}
        </div>
        {#if model.canSave}
          <SegmentedControl label={s.visitOutcome} {options} value={selected}
            onchange={(value) => { choice = value; }} />
        {:else if model.visit?.outcome}
          <p>{outcomeLabels[model.visit.outcome]}</p>
        {/if}
      </div>
    </Card>
    {#if model.canSave}
      <Button variant="primary" size="touch" block disabled={model.saving} onclick={save}>{s.saveOutcome(selected === 'fixed' ? s.firstVisitFix : outcomeLabels[selected])}</Button>
    {/if}
    {#if model.feedback}<p role="status">{model.feedback}</p>{/if}
  {/if}

  {#if model.requestState === 'sent'}
    <p role="status">{s.reviewRequested}</p>
  {:else}
    <Button variant={model.halted ? 'primary' : 'link'} size="touch" block disabled={!model.canAsk || model.requestState === 'sending'}
      onclick={model.askNetwork}>{model.halted ? s.sendClaim : s.askNetwork}</Button>
    {#if model.requestState === 'error'}<p role="alert">{s.requestFailed}</p>{/if}
  {/if}
  {#if model.halted && props.session.can('message.send')}
    <Button variant="link" size="touch" block href="#/tech/messages">{s.askNetwork}</Button>
  {/if}
  <ProposalPanel {decision} storedReason={props.storedReason} action={model.action} stopRules={model.stopRules} manual={model.manual} />
</article>

<style>
  article, .stack { display: grid; gap: var(--rb-s-3); min-width: 0; }
  article { max-width: 40rem; margin-inline: auto; overflow-wrap: anywhere; }
  .top, .pair { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: var(--rb-s-2); }
  p { margin: 0; }
</style>
