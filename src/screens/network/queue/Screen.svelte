<script lang="ts">
  import type { Company, SharedCase, Technician, Visit, WarrantyClaim } from '../../../domain';
  import type { QueueTriage } from '../../../ai/queue-triage/triage';
  import type { FirestoreRepository } from '../../../data/firestore/repository';
  import type { Repository, Unsubscribe } from '../../../data/repository';
  import { Badge, Banner, Button, Card, Field, Icon, NumberSafeText, SavedViews, Table, Text, Timeline, VerdictCard } from '../../../ui';
  import { queueTriage } from './queue';
  import { useApp } from '../../../app/context.svelte';
  import CaseThumbnail from './CaseThumbnail.svelte';
  import { strings as s } from './strings';

  import { caseEvents, extraViews, presentCase, savedViews, type PresentedCase } from './presentation';

  const columns: { key: keyof PresentedCase; label: string }[] = [
    { key: 'id', label: 'Case' }, { key: 'model', label: 'Device & Reason' }, { key: 'state', label: 'State' },
  ];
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
        technician, technician && companies.get(technician.companyId), visits.get(c.visitId));
    })
      .sort((a, b) => Number(b.stop) - Number(a.stop) || Number(b.urgent) - Number(a.urgent)
        || Date.parse(b.c.createdAt) - Date.parse(a.c.createdAt) || a.c.id.localeCompare(b.c.id));
  });
  const needle = $derived(query.trim().toLowerCase());
  const searched = $derived(rows.filter(row =>
    [row.id, row.model, row.c.payload.device.model, row.serial, row.partner].some(value => value?.toLowerCase().includes(needle))));
  const choices = $derived([...savedViews, ...(extra ? extraViews : [])].map(value => ({
    value, label: value, count: searched.filter(row => row.flags.some(flag => flag === value)).length,
  })));
  const matches = $derived(searched.filter(row => row.flags.some(flag => flag === filter)));
  const visible = $derived(matches.slice(0, limit));
  const selected = $derived(visible.find(row => row.id === selectedId) ?? visible[0]);
  const citation = $derived(selected?.c.decision?.docAnswer.citations[0]);
  const modelFailed = $derived(rows.some(row => row.triage?.state === 'failed'));

  function caseLink(id: string, path = 'case') {
    const url = new URL(location.href);
    url.searchParams.set('case', id);
    url.hash = '/network/' + path;
    return url.href;
  }

  function openCase(event: MouseEvent, id: string, path = 'case') {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    app.openCase(id);
    location.hash = '/network/' + path;
  }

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
  <Button variant="content" href={caseLink(row.id)} aria-label={`Open ${row.number ?? 'case'} · ${row.model}`}
    onclick={(event) => openCase(event, row.id)}>
    {#if row.c.payload.imageStored}
      <CaseThumbnail repository={app.repo} caseId={row.id} approvedHash={row.c.payload.imageSha256} />
    {/if}
    <span class="case-number">
      <Text variant="caption" mono><strong>{row.number ?? 'Case'}</strong></Text>
      <Text variant="caption" tone="muted" mono><NumberSafeText text={row.serial ?? 'Unreadable'} /></Text>
    </span>
  </Button>
{/snippet}

{#snippet device(row: PresentedCase)}
  <div class="device">
    <Badge tone={row.stop ? 'danger' : row.urgent || row.completeness === 'Incomplete' ? 'attention' : row.fixed ? 'success' : 'neutral'}>{row.badge}</Badge>
    <b>{row.model}</b>
    {#if row.triage?.origin}<Badge origin={row.triage.origin} />{/if}
  </div>
  <Text as="p" variant="caption" tone="muted">{row.summary}{row.partner ? ` · ${row.partner}` : ''}</Text>
{/snippet}

{#snippet state(row: PresentedCase)}
  <Badge tone={row.state === 'Unread' || row.state === 'Submitted' ? 'attention' : row.state.startsWith('Taken') ? 'success' : 'neutral'}>{row.state}</Badge>
  {#if row.count}<Text as="p" variant="caption" tone="muted">{row.count}{row.slaHours !== undefined ? ` · ${row.slaHours} h` : ''}</Text>{/if}
{/snippet}

<section class="queue" aria-labelledby="queue-heading">
  <header>
    <div class="title"><Text as="h1" id="queue-heading" variant="title">Cases &amp; claims</Text>
      {#if selected?.triage?.origin}<Badge origin={selected.triage.origin} />{/if}
      {#if modelFailed}<span class="model-status" role="status"><Icon name="chip" size={16} /><Text variant="caption" tone="muted">AI summary unavailable</Text></span>{/if}
    </div>
    <div class="title">
      {#if app.session.can('workorder.create')}<Button variant="secondary" icon="plus" href="#/network/dispatch?new">{s.newOrder}</Button>{/if}
    {#if selected?.adjudicate && app.session.can('claim.decide')}
      <Button variant="primary" href={caseLink(selected.id, 'claim')} onclick={event => openCase(event, selected.id, 'claim')}>
        Adjudicate {selected.number ?? 'claim'} →
      </Button>
    {/if}
    </div>
  </header>
  <p class="origin"><Text variant="caption" tone="muted">{s.origin}</Text></p>

  {#if error}
    <Banner kind="attention" title="Case queue unavailable">
      {#snippet action()}<Button onclick={() => attempt++}>Try again</Button>{/snippet}
    </Banner>
  {:else if !ready}
    <p role="status">Loading cases…</p>
  {:else}
    <div class="toolbar">
      <div class="views">
        <SavedViews label="Filter cases" items={choices} value={filter} onchange={select} />
        <Button variant="quiet" aria-label="More filters" aria-expanded={extra} onclick={toggleExtra}>…</Button>
      </div>
      <div class="search">
        <Field search type="search" label="Search serial or partner" placeholder="Search serial or partner"
          bind:value={query} oninput={() => limit = 20} />
      </div>
    </div>

    {#if selected}
      <div class="split">
        <div class="results">
          <Table caption="Case queue" {columns} rows={visible} rowKey="id" selected={selected.id}
            compact hideCaption onselect={(row) => { selectedId = row.id; }}>
            {#snippet cell(row, col)}
              {#if col.key === 'id'}{@render caseIdentity(row)}
              {:else if col.key === 'model'}{@render device(row)}
              {:else}{@render state(row)}{/if}
            {/snippet}
          </Table>
          {#if matches.length > limit}<Button size="touch" onclick={() => limit += 20}>Show more cases</Button>{/if}
        </div>

        <Card label="Selected case">
          <div class="panel">
            <div class="panel-head">
              <Text variant="eyebrow">{selected.number ?? 'Case'} · {selected.state}</Text>
              <Button variant="link" href={caseLink(selected.id)} onclick={event => openCase(event, selected.id)}>Open case</Button>
            </div>
            <VerdictCard tone={selected.stop ? 'stop' : selected.fixed ? 'success' : 'attention'}
              label={selected.badge} title={selected.model} code={selected.serial}
              detail={citation ? `${citation.pdfPage ? `p. ${citation.pdfPage}: ` : ''}“${citation.quote}”` : selected.summary} />
            <Card tone="inset">
              <div class="timeline">
                <Text as="h2" variant="eyebrow">Timeline</Text>
                <Timeline events={caseEvents(selected)} />
              </div>
            </Card>
            {#if selected.triage?.origin && !selected.stop}
              <Text as="p" variant="caption" tone="muted">{selected.urgent ? 'Urgent' : 'Normal priority'} · {selected.triage.reason}</Text>
            {/if}
            {#if selected.suggested}<Text as="p" variant="caption" tone="muted">Suggested unjustified</Text>{/if}
          </div>
        </Card>
      </div>
    {:else if cases.length}
      <div class="empty"><Text as="h2" variant="lead">No matching cases</Text><Button size="touch" onclick={clearFilters}>Clear filters</Button></div>
    {:else}
      <Text as="h2" variant="lead">No shared cases yet</Text>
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
