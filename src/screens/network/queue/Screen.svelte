<script lang="ts">
  import type { SharedCase, WarrantyClaim } from '../../../domain';
  import type { QueueTriage } from '../../../ai/queue-triage/triage';
  import type { FirestoreRepository } from '../../../data/firestore/repository';
  import type { Repository, Unsubscribe } from '../../../data/repository';
  import { Badge, Banner, Button, Icon, ListRow } from '../../../ui';
  import { filters, queueRow, queueTriage, type QueueFilter } from './queue';
  import { useApp } from '../../../app/context.svelte';

  const app = useApp();

  let cases = $state.raw<SharedCase[]>([]);
  let claims = $state.raw<WarrantyClaim[]>([]);
  let answers = $state.raw(new Map<string, QueueTriage>());
  let ready = $state(false);
  let error = $state(false);
  let attempt = $state(0);
  let filter = $state<QueueFilter>('All cases');
  let query = $state('');
  let limit = $state(20);

  const rows = $derived.by(() => {
    const linked = new Map(claims.flatMap(claim => claim.caseIds.map(id => [id, claim] as const)));
    const byId = new Map(claims.map(claim => [claim.id, claim]));
    return cases.map(c => queueRow(c, c.claimId ? byId.get(c.claimId) : linked.get(c.id), answers.get(c.id)))
      .sort((a, b) => Number(b.stop) - Number(a.stop) || Number(b.urgent) - Number(a.urgent)
        || Date.parse(b.c.createdAt) - Date.parse(a.c.createdAt) || a.c.id.localeCompare(b.c.id));
  });
  const searched = $derived(rows.filter(({c}) =>
    [c.id, c.payload.card.equipment, c.payload.device.model, c.payload.device.serialNumber]
      .some(value => value?.toLowerCase().includes(query.trim().toLowerCase()))));
  const matches = $derived(searched.filter(row => row.categories.includes(filter)));
  const modelFailed = $derived(rows.some(row => row.triage?.state === 'failed'));

  function caseLink(id: string) {
    const url = new URL(location.href);
    url.searchParams.set('case', id);
    url.hash = '/network/case';
    return url.href;
  }

  function openCase(event: MouseEvent, id: string) {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    app.openCase(id);
    location.hash = '/network/case';
  }

  function select(next: QueueFilter) { filter = next; limit = 20; }
  function clearFilters() { query = ''; select('All cases'); }

  $effect(() => {
    attempt;
    const repo: Repository & Partial<Pick<FirestoreRepository, 'watchStatus'>> = app.repo;
    const off: Unsubscribe[] = [];
    const triage = queueTriage(result => { answers = result; });
    let haveCases = false;
    let haveClaims = false;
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
      if (repo.watchStatus) off.push(repo.watchStatus(status => {
        if (status.error || status.released) fail();
      }));
    } catch {
      fail();
    }
    return disconnect;
  });
</script>

<section class="queue" aria-labelledby="queue-heading">
  <header>
    <h1 id="queue-heading">Cases and claims</h1>
    <label class="search">
      <Icon name="search" size={20} />
      <input type="search" aria-label="Search by case, device or serial" placeholder="Case, device or serial" bind:value={query} oninput={() => limit = 20} />
    </label>
  </header>

  {#if error}
    <Banner kind="attention" title="Case queue unavailable">
      {#snippet action()}<Button onclick={() => attempt++}>Try again</Button>{/snippet}
    </Banner>
  {:else if !ready}
    <p role="status">Loading cases…</p>
  {:else}
    <div class="filters" role="group" aria-label="Filter cases">
      {#each filters as choice}
        <button type="button" aria-pressed={filter === choice} onclick={() => select(choice)}>
          {choice} <span>{searched.filter(r => r.categories.includes(choice)).length}</span>
        </button>
      {/each}
    </div>
    {#if modelFailed}
      <Banner kind="no-model" title="AI summary unavailable">Cases without a summary show the approved service card.</Banner>
    {/if}
    {#if matches.length}
      <ul aria-label="Case queue">
        {#each matches.slice(0, limit) as row (row.c.id)}
          {@const card = row.c.payload.card}
          <li>
            <ListRow title={card.equipment?.trim() || row.c.payload.device.model || 'Unidentified device'}
              meta={[row.c.id, row.c.payload.device.serialNumber].filter(Boolean).join(' · ')}
              href={caseLink(row.c.id)} onclick={event => openCase(event, row.c.id)}>
              {#snippet below()}
                <span class="badges">
                  {#if row.stop}<Badge tone="danger">STOP · Urgent</Badge>
                  {:else if row.urgent}<Badge tone="attention">Urgent</Badge>
                  {:else if row.triage?.urgency === 'normal'}<Badge>Normal priority</Badge>
                  {:else}<Badge>{row.triage ? 'Priority unassessed' : 'Checking priority…'}</Badge>{/if}
                  <Badge tone={row.completeness === 'Complete' ? 'neutral' : 'attention'}>{row.completeness}</Badge>
                  {#if row.suggested}<Badge tone="attention">Suggested unjustified</Badge>{/if}
                </span>
                <span class="summary">{row.triage?.summary || card.symptom?.trim() || 'No symptom recorded.'}</span>
                {#if row.triage?.origin}
                  <span class="source"><Badge origin={row.triage.origin} /> {row.triage.reason ?? ''}</span>
                {:else if row.triage?.state === 'empty'}
                  <span class="source">No approved text to summarize</span>
                {/if}
              {/snippet}
            </ListRow>
          </li>
        {/each}
      </ul>
      {#if matches.length > limit}<Button size="touch" onclick={() => limit += 20}>Show more cases</Button>{/if}
    {:else if cases.length}
      <div class="empty"><h2>No matching cases</h2><Button size="touch" onclick={clearFilters}>Clear filters</Button></div>
    {:else}
      <div class="empty"><h2>No shared cases yet</h2><p>Approved service cards appear here.</p></div>
    {/if}
  {/if}
</section>

<style>
  .queue { display: grid; min-width: 0; gap: var(--rb-s-4); color: var(--rb-ink); font: var(--rb-t-body); }
  header { display: flex; flex-wrap: wrap; gap: var(--rb-s-4); align-items: center; justify-content: space-between; }
  h1 { font: var(--rb-t-display); letter-spacing: -0.025em; }
  h2 { font: var(--rb-t-lead); }
  .search { max-width: 100%; display: flex; align-items: center; gap: var(--rb-s-2); padding: 0 var(--rb-s-3); background: var(--rb-bg); border: 1px solid var(--rb-line); border-radius: var(--rb-r-sm); color: var(--rb-ink-muted); }
  input { border: 0; min-width: 0; min-height: var(--rb-hit-pointer); width: 100%; background: transparent; color: var(--rb-ink); font: var(--rb-t-body); }
  .filters, .badges, .source { display: flex; align-items: center; flex-wrap: wrap; gap: var(--rb-s-2); }
  button { background: transparent; border: 0; border-radius: var(--rb-r-sm); color: var(--rb-ink-muted); min-height: var(--rb-hit-pointer); padding: 0 var(--rb-s-3); font: var(--rb-t-body-strong); cursor: pointer; }
  button[aria-pressed='true'] { color: var(--rb-on-action); background: var(--rb-action); }
  button span { font: var(--rb-t-caption); font-variant-numeric: tabular-nums; }
  ul { padding: 0; margin: 0; list-style: none; border-block: 1px solid var(--rb-line); background: var(--rb-bg); }
  li + li { border-top: 1px solid var(--rb-line); }
  .badges, .summary, .source { width: 100%; overflow-wrap: anywhere; }
  .source { font: var(--rb-t-caption); color: var(--rb-ink-muted); }
  .empty { display: grid; justify-items: start; gap: var(--rb-s-3); padding: var(--rb-s-5) 0; }
  :is(button, input):focus-visible { outline: 2px solid var(--rb-focus); outline-offset: 2px; }
  button:active { background: var(--rb-surface-strong); color: var(--rb-ink); }
  @media (hover: hover) and (pointer: fine) { button[aria-pressed='false']:hover { background: var(--rb-surface); } }
  @media (max-width: 760px) {
    .search { width: 100%; }
    input, button { min-height: var(--rb-hit); }
    .filters { gap: var(--rb-s-1); }
  }
  @media (prefers-reduced-motion: reduce) { button, input { transition: none; } }
</style>
