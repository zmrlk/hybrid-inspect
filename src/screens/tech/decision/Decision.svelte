<script lang="ts">
  import Outcome from './Outcome.svelte';
  import { onMount } from 'svelte';
  import { Badge, Banner, Button } from '../../../ui';
  import { activeRole, can } from '../../../app/session.svelte';
  import type { Repository } from '../../../data/repository';
  import type { SharedCase, ServiceDecision } from '../../../domain';
  import { headings, reviewAction } from './review';
  import { watchRecord } from './record.svelte';

  let { repository, record, decision, connected }: {
    repository: Repository; record: SharedCase; decision: ServiceDecision; connected: boolean;
  } = $props();
  const repo = () => repository;
  const device = watchRecord(repo, 'devices', () => record.deviceId);
  const tech = watchRecord(repo, 'technicians', () => record.technicianId);
  const pack = watchRecord(repo, 'devicePacks', () => device()?.packId ?? null);
  const action = watchRecord(repo, 'fieldActions', () => decision.fieldActionId);
  const document = watchRecord(repo, 'docLibrary', () => action()?.source.docId ?? null);
  const visit = watchRecord(repo, 'visits', () => record.visitId);
  let day = $state(new Date().toISOString().slice(0, 10));
  onMount(() => {
    const clock = setInterval(() => { day = new Date().toISOString().slice(0, 10); }, 1000);
    return () => clearInterval(clock);
  });

  const issue = $derived(reviewAction(decision, device(), pack(), action(), tech(), document(), day));
  const repair = $derived(decision.kind === 'fix_on_site' && decision.stopRuleIds.length === 0);
  const kind = $derived(decision.kind === 'fix_on_site' && !repair ? 'stop' : decision.kind);
  const safety = $derived([...new Set([...(action()?.safety ?? []), ...decision.safetyFirst])]);
  let confirmed = $state(false);
  $effect(() => {
    decision; action(); device(); pack(); tech(); document(); connected; day;
    confirmed = false;
  });
  let requestState = $state<'idle' | 'sending' | 'sent' | 'error'>('idle');
  async function askNetwork() {
    if (!connected || requestState === 'sent' || requestState === 'sending' || !can('message.send')) return;
    requestState = 'sending';
    try {
      await repository.put('messages', {
        id: crypto.randomUUID(), caseId: record.id, from: { role: activeRole().id, id: record.technicianId },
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
    <div class="detail">{record.payload.card.equipment ?? device()?.model ?? 'Service case'} · {record.id}</div>
    <h2 class="verdict">{headings[kind]}</h2>
    <Badge origin={decision.origin} />
  </header>
  <div class="layout">
    <div class="main">
      {#if !connected || decision.origin === 'on_device' && !confirmed}
        <Banner kind="offline" title={connected ? 'Offline decision' : 'Offline — confirm when connected'}>
          {connected ? 'Connection restored. Review the conditions before continuing.' : 'Reconnect to confirm the conditions or contact the service network.'}
        </Banner>
      {/if}
      {#if repair}
        <section>
          <h2>Before you start</h2>
          {#if issue}
            <Banner kind="attention" title="Repair steps locked">{issue}</Banner>
          {:else if action() && document()}
            <p class="action-title">{action()!.title}</p>
            {#if safety.length}<ul>{#each safety as item}<li>{item}</li>{/each}</ul>{/if}
            <p>Authorization valid · {action()!.minAuthorization.replaceAll('_', ' ')}</p>
            <p>Engineer approval · {action()!.approvedBy!.engineerId}</p>
            <blockquote>{action()!.source.quote}<cite>{document()!.title} · PDF page {action()!.source.pdfPage}</cite></blockquote>
            {#if confirmed && connected}
              <h2>Approved steps</h2>
              <ol>{#each action()!.steps as step}<li>{step}</li>{/each}</ol>
            {:else}
              <Button variant="primary" size="touch" disabled={!connected} onclick={() => { confirmed = true; }}>Confirm conditions and view steps</Button>
            {/if}
          {/if}
        </section>
      {:else}
        <Banner kind={kind === 'stop' ? 'stop' : 'info'} title={kind === 'stop' ? 'Do not start a repair' : 'Next step'}>
          {decision.kind === 'fix_on_site' ? 'A stop rule applies to this case.' : decision.summary}
        </Banner>
        {#if decision.missingEvidence.length}
          <section><h2>Evidence needed</h2><ul>{#each decision.missingEvidence as item}<li>{item.replaceAll('_', ' ')}</li>{/each}</ul></section>
        {/if}
        {#each decision.docAnswer.citations as citation}
          <blockquote>{citation.quote}<cite>{citation.docId ?? citation.url}{citation.pdfPage ? ' · PDF page ' + citation.pdfPage : ''}</cite></blockquote>
        {/each}
      {/if}
      <div>
        {#if requestState === 'sent'}
          <Banner kind="info" title="Review requested">The service network can reply in this case.</Banner>
        {:else}
          <Button variant={repair && !issue ? 'secondary' : 'primary'} size="touch" disabled={!connected || !can('message.send') || requestState === 'sending'} onclick={askNetwork}>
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
        {#if decision.warranty.quote}<blockquote>{decision.warranty.quote}{#if decision.warranty.pdfPage}<cite>Warranty terms · PDF page {decision.warranty.pdfPage}</cite>{/if}</blockquote>{/if}
      </section>
      <section><h2>Parts availability</h2>
        {#each decision.partsAvailability as part}
          <div class="part"><strong>{part.name}</strong><small>{part.partNumber}</small>
            <span>Van · {part.inVan}</span><span>Warehouse · {part.inWarehouse}</span>
          </div>
        {:else}<p>No parts listed for this decision.</p>{/each}
      </section>
      {#if visit() && visit()!.technicianId === record.technicianId && (visit()!.outcome || visit()!.status === 'on_site')}<section><Outcome {repository} visit={visit()!} /></section>{/if}
    </aside>
  </div>
</div>

<style>
  .decision { display: grid; gap: var(--rb-s-5); color: var(--rb-ink); font: var(--rb-t-body); overflow-wrap: anywhere; }
  header { display: grid; justify-items: start; gap: var(--rb-s-2); }
  .verdict { font: var(--rb-t-display); }
  h2 { font: var(--rb-t-title); }
  .detail, small, cite { font: var(--rb-t-caption); color: var(--rb-ink-muted); }
  .layout, .main, aside { display: grid; gap: var(--rb-s-5); align-content: start; min-width: 0; }
  section { display: grid; gap: var(--rb-s-3); align-content: start; }
  section, aside { border-top: 1px solid var(--rb-line); padding-top: var(--rb-s-4); }
  .action-title { font: var(--rb-t-lead); }
  .action-title::first-letter { text-transform: uppercase; }
  blockquote { display: grid; gap: var(--rb-s-2); padding: var(--rb-s-3) var(--rb-s-4); background: var(--rb-surface); border-radius: var(--rb-r-sm); margin: 0; }
  ul, ol { display: grid; gap: var(--rb-s-2); margin: 0; padding-inline-start: var(--rb-s-5); }
  aside { border: 0; padding: 0; }
  .part { display: grid; grid-template-columns: 1fr 1fr; gap: var(--rb-s-1); font-variant-numeric: tabular-nums; }
  .part strong, .part small { grid-column: 1 / -1; }
  @media (min-width: 761px) { .layout { grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: var(--rb-s-7); } }
</style>
