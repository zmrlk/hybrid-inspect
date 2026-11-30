<script lang="ts">
  import { t } from '../../../lib/i18n/index.svelte';
  import type { Company, SharedCase, Technician, Visit, WarrantyClaim } from '../../../domain';
  import type { QueueTriage } from '../../../ai/queue-triage/triage';
  import type { FirestoreRepository } from '../../../data/firestore/repository';
  import type { Repository, Unsubscribe } from '../../../data/repository';
  import { Badge, Banner, Button, Card, Field, Icon, NumberSafeText, SavedViews, Table, Text, Timeline, VerdictCard } from '../../../ui';
  import { caseLink, openCase } from '../caseLink';
  import { queueTriage } from './queue';
  import { useApp } from '../../../app/context.svelte';
  import CaseThumbnail from './CaseThumbnail.svelte';
  import { strings as s } from './strings';

  import { caseEvents, extraViews, presentCase, savedViews, type PresentedCase } from './presentation';

  const columns: { key: keyof PresentedCase; label: string }[] = $derived([
    { key: 'id', label: s.case }, { key: 'model', label: s.deviceReason }, { key: 'state', label: s.state },
  ]);
  const app = useApp();

  let cases = $state.raw<SharedCase[]>([]);
  let claims = $state.raw<WarrantyClaim[]>([]);
  let answers = $state.raw(new Map<string, QueueTriage>());
  let ready = $state(false);
  let error = $state(false);
  let attempt = $state(0);
  let filter = $state('Needs decision');
  let extra = $state(false);
  let selectedId = $state('');
  let technicians = $state.raw(new Map<string, Technician>());
  let companies = $state.raw(new Map<string, Company>());
  let visits = $state.raw(new Map<string, Visit>());
  let query = $state('');
  let limit = $state(20);

  const rows = $derived.by(() => {
    const linked = new Map(claims.flatMap(claim => claim.caseIds.map(id => [id, claim] as const)));
    const byId = new Map(claims.map(claim => [claim.id, claim]));
    return cases.map(c => {
      const technician = technicians.get(c.technicianId);
      return presentCase(c, c.claimId ? byId.get(c.claimId) : linked.get(c.id), answers.get(c.id),
        technician, technician && companies.get(technician.companyId), c.visitId ? visits.get(c.visitId) : undefined);
    })
      .sort((a, b) => Number(b.stop) - Number(a.stop) || Number(b.urgent) - Number(a.urgent)
        || Date.parse(b.c.createdAt) - Date.parse(a.c.createdAt) || a.c.id.localeCompare(b.c.id));
  });
  const needle = $derived(query.trim().toLowerCase());
  const searched = $derived(rows.filter(row =>
    [row.id, row.model, row.c.payload.device.model, row.serial, row.partner].some(value => value?.toLowerCase().includes(needle))));
  function viewLabel(value: string) {
    const labels: Record<string, string> = {
      'Unread': s.unread,
      'Submitted': s.submitted,
      'Taken': s.taken,
      'Returned': s.returned,
      'Draft': s.draft,
      'Accepted': s.accepted,
      'Rejected': s.rejected,
      'Unjustified': s.unjustified,
      'Closed': s.closed,
      'Incomplete': s.incomplete,
      'Missing photo': s.missingPhoto,
      'Priority unassessed': s.unassessed,
      'Checking priority…': s.checking,
      'Needs decision': s.needsDecision,
      'Missing evidence': s.missingEvidence,
      'Fixed': s.fixed,
      'All': s.all,
      'Urgent': s.urgent,
      'Complete': s.complete,
      'Suggested unjustified': s.suggestedUnjustified,
      'Normal priority': s.normalPriority,
    };
    const [status, ...detail] = value.split(' · ');
    return [labels[status!] ?? status, ...detail].join(' · ');
  }
  const choices = $derived([...savedViews, ...(extra ? extraViews : [])].map(value => ({
    value, label: viewLabel(value), count: searched.filter(row => row.flags.some(flag => flag === value)).length,
  })));
  const matches = $derived(searched.filter(row => row.flags.some(flag => flag === filter)));
  const visible = $derived(matches.slice(0, limit));
  // STOP stays first in the list, but the preview and the main action open on the newest case still waiting for the network.
  const settled = ['Returned', 'Accepted', 'Rejected', 'Closed', 'Unjustified'];
  const waiting = $derived(visible.filter(row => !settled.includes(row.state) && !row.state.startsWith('Taken')));
  const newest = $derived((waiting.length ? waiting : visible).reduce<PresentedCase | undefined>((best, row) => !best || Date.parse(row.c.createdAt) > Date.parse(best.c.createdAt) ? row : best, undefined));
  const selected = $derived(visible.find(row => row.id === selectedId) ?? newest);
  const citation = $derived(selected?.c.decision?.docAnswer.citations[0]);
  const modelFailed = $derived(rows.some(row => row.triage?.state === 'failed'));

  function select(next: string) { filter = next; limit = 20; }
  function clearFilters() { query = ''; select('All'); }
  function toggleExtra() {
    extra = !extra;
    if (!extra && extraViews.some(view => view === filter)) select('All');
  }

  $effect(() => {
    attempt;
    const repo: Repository & Partial<Pick<FirestoreRepository, 'watchStatus'>> = app.repo;
    const off: Unsubscribe[] = [];
    const triage = queueTriage(result => { answers = result; });
    let haveCases = false;
    let haveClaims = false;
    selectedId = '';
    technicians = new Map();
    companies = new Map();
    visits = new Map();
    ready = false;
    error = false;
    claims = [];
    cases = [];
    answers = new Map();

    function disconnect() {
      triage.close();
      off.splice(0).forEach(unsubscribe => unsubscribe());
    }
    function fail() {
      disconnect();
      error = true;
      cases = [];
      claims = [];
      answers = new Map();
    }
    try {
      off.push(repo.subscribe('cases', {}, docs => {
        cases = docs;
        haveCases = true;
        ready = haveClaims;
        triage.update(docs);
      }));
      off.push(repo.subscribe('claims', {}, docs => {
        claims = docs;
        haveClaims = true;
        ready = haveCases;
      }));
      off.push(repo.subscribe('technicians', {}, docs => { technicians = new Map(docs.map(t => [t.id, t])); }));
      off.push(repo.subscribe('companies', {}, docs => { companies = new Map(docs.map(c => [c.id, c])); }));
      off.push(repo.subscribe('visits', {}, docs => { visits = new Map(docs.map(v => [v.id, v])); }));
      if (repo.watchStatus) off.push(repo.watchStatus(status => {
        if (status.error || status.released) fail();
      }));
    } catch {
      fail();
    }
    return disconnect;
  });
</script>

{#snippet caseIdentity(row: PresentedCase)}
  <Button variant="content" href={caseLink(row.id)} aria-label={`${s.open} ${row.number ?? s.caseObject} · ${row.model}`}
    onclick={(event) => openCase(app.openCase, event, row.id)}>
    {#if row.c.payload.imageStored}
      <CaseThumbnail repository={app.repo} caseId={row.id} approvedHash={row.c.payload.imageSha256} />
    {/if}
    <span class="case-number">
      <Text variant="caption" mono><strong>{row.number ?? s.case}</strong></Text>
      <Text variant="caption" tone="muted" mono><NumberSafeText text={row.serial ?? s.unreadable} /></Text>
    </span>
  </Button>
{/snippet}

{#snippet device(row: PresentedCase)}
  <div class="device">
    <Badge tone={row.stop ? 'danger' : row.urgent || row.completeness === 'Incomplete' ? 'attention' : row.fixed ? 'success' : 'neutral'}>{viewLabel(row.badge)}</Badge>
    <b>{row.model}</b>
    {#if row.triage?.origin}<Badge origin={row.triage.origin} />{/if}
  </div>
  <Text as="p" variant="caption" tone="muted">{row.summary}{row.partner ? ` · ${row.partner}` : ''}</Text>
{/snippet}

{#snippet state(row: PresentedCase)}
  <Badge tone={row.state === 'Unread' || row.state === 'Submitted' ? 'attention' : row.state.startsWith('Taken') ? 'success' : 'neutral'}>{viewLabel(row.state)}</Badge>
  {#if row.count}<Text as="p" variant="caption" tone="muted">{row.count}{row.slaHours !== undefined ? ` · ${row.slaHours} h` : ''}</Text>{/if}
{/snippet}

<section class="queue" aria-labelledby="queue-heading">
  <header>
    <div class="title"><Text as="h1" id="queue-heading" variant="title">{s.casesClaims}</Text>
      {#if selected?.triage?.origin}<Badge origin={selected.triage.origin} />{/if}
      {#if modelFailed}<span class="model-status" role="status"><Icon name="chip" size={16} /><Text variant="caption" tone="muted">{s.aiSummaryUnavailable}</Text></span>{/if}
    </div>
    <div class="title">
      {#if app.session.can('workorder.create')}<Button variant="secondary" icon="plus" href="#/network/dispatch?new">{s.newOrder}</Button>{/if}
    {#if selected?.adjudicate && app.session.can('claim.decide')}
      <Button variant="primary" href={caseLink(selected.id, 'claim')} onclick={event => openCase(app.openCase, event, selected.id, 'claim')}>
        {s.adjudicate} {selected.number ?? s.claim} →
      </Button>
    {:else if selected}
      <Button variant="primary" href={caseLink(selected.id)} onclick={event => openCase(app.openCase, event, selected.id)}>
        {s.openCase} {selected.number ?? ''} →
      </Button>
    {/if}
    </div>
  </header>
  <p class="origin"><Text variant="caption" tone="muted">{s.origin}</Text></p>

  {#if error}
    <Banner kind="attention" title={s.caseQueueUnavailable}>
      {#snippet action()}<Button onclick={() => attempt++}>{s.tryAgain}</Button>{/snippet}
    </Banner>
  {:else if !ready}
    <p role="status">{s.loadingCases}</p>
  {:else}
    <div class="toolbar">
      <div class="views">
        <SavedViews label={s.filterCases} items={choices} value={filter} onchange={select} />
        <Button variant="quiet" aria-label={s.moreFilters} aria-expanded={extra} onclick={toggleExtra}>…</Button>
      </div>
      <div class="search">
        <Field search type="search" label={s.searchSerialOrPartner} placeholder={s.searchSerialOrPartner}
          bind:value={query} oninput={() => limit = 20} />
      </div>
    </div>

    {#if selected}
      <div class="split">
        <div class="results">
          <Table caption={s.caseQueue} {columns} rows={visible} rowKey="id" selected={selected.id}
            compact hideCaption onselect={(row) => { selectedId = row.id; }}>
            {#snippet cell(row, col)}
              {#if col.key === 'id'}{@render caseIdentity(row)}
              {:else if col.key === 'model'}{@render device(row)}
              {:else}{@render state(row)}{/if}
            {/snippet}
          </Table>
          {#if matches.length > limit}<Button size="touch" onclick={() => limit += 20}>{s.showMoreCases}</Button>{/if}
        </div>

        <Card label={s.selectedCase}>
          <div class="panel">
            <div class="panel-head">
              <Text variant="eyebrow">{selected.number ?? s.case} · {viewLabel(selected.state)}</Text>
              <Button variant="link" href={caseLink(selected.id)} onclick={event => openCase(app.openCase, event, selected.id)}>{s.openCase}</Button>
            </div>
            <VerdictCard tone={selected.stop ? 'stop' : selected.fixed ? 'success' : selected.urgent || selected.completeness === 'Incomplete' ? 'attention' : 'neutral'}
              label={viewLabel(selected.badge)} title={selected.model} code={selected.serial}
              detail={citation ? `${citation.pdfPage ? `${t('ui.citation.page', citation.pdfPage)}: ` : ''}“${citation.quote}”` : selected.summary} />
            <Card tone="inset">
              <div class="timeline">
                <Text as="h2" variant="eyebrow">{s.timeline}</Text>
                <Timeline events={caseEvents(selected)} />
              </div>
            </Card>
            {#if selected.triage?.origin && !selected.stop}
              <Text as="p" variant="caption" tone="muted">{selected.urgent ? s.urgent : s.normalPriority} · {selected.triage.reason}</Text>
            {/if}
            {#if selected.suggested}<Text as="p" variant="caption" tone="muted">{s.suggestedUnjustified}</Text>{/if}
          </div>
        </Card>
      </div>
    {:else if cases.length}
      <div class="empty"><Text as="h2" variant="lead">{s.noMatchingCases}</Text><Button size="touch" onclick={clearFilters}>{s.clearFilters}</Button></div>
    {:else}
      <Text as="h2" variant="lead">{s.noSharedCasesYet}</Text>
    {/if}
  {/if}
</section>

<style>
  .queue, .panel, .results, .timeline { display: grid; min-width: 0; }
  .queue { gap: var(--rb-s-5); }
  header, .toolbar, .panel-head, .views, .title, .device, .model-status { display: flex; align-items: center; gap: var(--rb-s-2); }
  header, .toolbar, .panel-head { justify-content: space-between; flex-wrap: wrap; }
  .origin { margin: var(--rb-s-2) 0 0; }
  header { padding-bottom: var(--rb-s-3); border-bottom: 1px solid var(--rb-line); }
  .title { flex-wrap: wrap; }
  .toolbar, .title { gap: var(--rb-s-4); }
  .views, .device { flex-wrap: wrap; }
  .split { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); gap: var(--rb-s-5); align-items: start; }
  .results, .panel, .timeline, .empty { gap: var(--rb-s-3); }
  .case-number { display: grid; min-width: 0; }
  .device { row-gap: var(--rb-s-1); margin-bottom: var(--rb-s-1); overflow-wrap: anywhere; }
  .empty { display: grid; justify-items: start; }
  @media (min-width: 761px) {
    header { margin: calc(-1 * var(--rb-s-5)) calc(-1 * var(--rb-s-5)) 0; padding: var(--rb-s-3) var(--rb-s-5); min-height: var(--rb-s-8); }
    .search { width: min(100%, 26ch); }
  }
  @media (max-width: 1100px) { .split { grid-template-columns: minmax(0, 1fr); } }
  @media (max-width: 760px) {
    .search { width: 100%; }
    .queue { gap: var(--rb-s-4); }
  }
</style>
