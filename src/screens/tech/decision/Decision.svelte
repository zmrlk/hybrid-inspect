<script lang="ts">
  import Outcome from './Outcome.svelte';
  import Citation from './Citation.svelte';
  import { onMount } from 'svelte';
  import { Badge, Banner, Button } from '../../../ui';
  import type { AppSession } from '../../../app/context.svelte';
  import type { Repository } from '../../../data/repository';
  import type { SharedCase, ServiceDecision } from '../../../domain';
  import { headings, reviewAction } from './review';
  import { watchRecord } from './record.svelte';

  let { repository, record, decision, connected, session }: {
    repository: Repository; record: SharedCase; decision: ServiceDecision; connected: boolean; session: AppSession;
  } = $props();
  const repo = () => repository;
  const device = watchRecord(repo, 'devices', () => record.deviceId);
  const tech = watchRecord(repo, 'technicians', () => record.technicianId);
  const pack = watchRecord(repo, 'devicePacks', () => device.current?.packId ?? null);
  const action = watchRecord(repo, 'fieldActions', () => decision.fieldActionId);
  const manual = watchRecord(repo, 'docLibrary', () => action.current?.source.docId ?? decision.docAnswer.citations[0]?.docId ?? null);
  const visit = watchRecord(repo, 'visits', () => record.visitId);
  let day = $state(new Date().toISOString().slice(0, 10));
  onMount(() => {
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      clearTimeout(timer);
      const now = new Date();
      day = now.toISOString().slice(0, 10);
      timer = setTimeout(refresh, now.setUTCHours(24, 0, 0, 0) - Date.now() + 1);
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', refresh); };
  });

  const issue = $derived(reviewAction(decision, device.current, pack.current, action.current, tech.current, manual.current, day));
  const repair = $derived(decision.kind === 'fix_on_site' && decision.stopRuleIds.length === 0);
  const halted = $derived(decision.kind === 'stop' || decision.stopRuleIds.length > 0);
  const kind = $derived(decision.kind === 'fix_on_site' && !repair ? 'stop' : decision.kind);
  const loading = $derived(device.loading || tech.loading || pack.loading || action.loading || manual.loading);
  const inspectionTitle = $derived(repair && issue && !loading ? 'Review before repair' : headings[kind]);
  const safety = $derived([...new Set([...(action.current?.safety ?? []), ...decision.safetyFirst])]);
  let confirmed = $state(false);
  $effect(() => {
    // A changed safety condition requires a new acknowledgement, even for the same case.
    void [decision, action.current, device.current, pack.current, tech.current, manual.current, connected, day];
    confirmed = false;
  });
  let requestState = $state<'idle' | 'sending' | 'sent' | 'error'>('idle');
  async function askNetwork() {
    if (!connected || requestState === 'sent' || requestState === 'sending' || !session.can('message.send')) return;
    requestState = 'sending';
    try {
      await repository.put('messages', {
        id: crypto.randomUUID(), caseId: record.id, from: { role: session.role.id, id: record.technicianId },
        text: 'Please review the service decision and confirm the next step for this case.',
        kind: 'info_request', at: new Date().toISOString(), draftOrigin: null,
      });
      requestState = 'sent';
    } catch {
      requestState = 'error';
    }
  }
</script>

<div class="decision">
  <header>
    <div class="detail">{record.payload.card.equipment ?? device.current?.model ?? 'Service case'} · {record.id}</div>
    <h2 class="verdict">{inspectionTitle}</h2>
    <Badge origin={decision.origin} />
  </header>
  <div class="layout">
    <div class="main">
      {#if !connected || decision.origin === 'on_device' && !confirmed}
        <Banner kind="offline" title={connected ? 'Offline decision' : 'Offline — confirm when connected'}>
          {connected ? (repair ? 'Review the conditions before continuing.' : 'Ask the service network to confirm this decision.') : 'Reconnect to confirm the conditions or contact the service network.'}
        </Banner>
      {/if}
      {#if repair}
        <section>
          <h2>Before you start</h2>
          {#if loading}
            <p role="status">Checking repair conditions…</p>
          {:else if issue}
            <Banner kind="attention" title="Repair steps locked">{issue}</Banner>
          {:else if action.current && manual.current}
            <p class="action-title">{action.current.title}</p>
            {#if safety.length}<ul>{#each safety as item}<li>{item}</li>{/each}</ul>{/if}
            <p>Authorization valid · {action.current.minAuthorization.replaceAll('_', ' ')}</p>
            <p>Engineer approval · {action.current.approvedBy!.engineerId}</p>
            <Citation citation={action.current.source} title={manual.current.title} />
            {#if confirmed && connected}
              <h2>Approved steps</h2>
              <ol>{#each action.current.steps as step}<li>{step}</li>{/each}</ol>
            {:else}
              <Button variant="primary" size="touch" disabled={!connected} onclick={() => { confirmed = true; }}>Confirm conditions and view steps</Button>
            {/if}
          {/if}
        </section>
      {:else}
        <Banner kind={halted ? 'stop' : 'info'} title={halted ? 'Do not start a repair' : 'Next step'}>
          {decision.kind === 'fix_on_site' ? 'A stop rule applies to this case.' : decision.summary}
        </Banner>
        {#if decision.missingEvidence.length}
          <section><h2>Evidence needed</h2><ul>{#each decision.missingEvidence as item}<li>{item.replaceAll('_', ' ')}</li>{/each}</ul></section>
        {/if}
        {#each decision.docAnswer.citations as citation}
          <Citation {citation} title={manual.current?.id === citation.docId && manual.current
            ? manual.current.title : citation.source === 'library' ? 'Manufacturer document' : 'External source'} />
        {/each}
      {/if}
      <div>
        {#if requestState === 'sent'}
          <Banner kind="info" title="Review requested">The service network can reply in this case.</Banner>
        {:else}
          <Button variant={repair && !issue ? 'secondary' : 'primary'} size="touch" disabled={!connected || !session.can('message.send') || requestState === 'sending'} onclick={askNetwork}>
            {requestState === 'sending' ? 'Sending request…' : 'Ask the service network'}
          </Button>
          {#if requestState === 'error'}<p role="alert">The request could not be sent. Try again.</p>{/if}
        {/if}
      </div>
    </div>
    <aside aria-label="Visit details">
      <section><h2>Warranty</h2>
        <p class="action-title">{decision.warranty.status.replaceAll('_', ' ').toLowerCase()}</p>
        <p>{decision.warranty.reason}</p>
        {#if decision.warranty.quote && (repair || !decision.docAnswer.citations.some(c =>
          c.quote === decision.warranty.quote && c.pdfPage === decision.warranty.pdfPage))}
          <blockquote>{decision.warranty.quote}
            {#if decision.warranty.pdfPage}<cite>Warranty terms · PDF page {decision.warranty.pdfPage}</cite>{/if}
          </blockquote>
        {/if}
      </section>
      <section><h2>Parts availability</h2>
        {#each decision.partsAvailability as part}
          <div class="part"><strong>{part.name}</strong><small>{part.partNumber}</small>
            <span>Van · {part.inVan}</span><span>Warehouse · {part.inWarehouse}</span>
          </div>
        {:else}<p>No parts listed for this decision.</p>{/each}
      </section>
      {#if visit.current && visit.current.technicianId === record.technicianId && visit.current.workOrderId === record.workOrderId
        && (visit.current.outcome || visit.current.status === 'on_site')}
        <section><Outcome {repository} canSave={session.can('case.capture')} visit={visit.current} /></section>
      {/if}
    </aside>
  </div>
</div>
