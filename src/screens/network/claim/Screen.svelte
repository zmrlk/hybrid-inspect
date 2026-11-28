<script lang="ts">
  import { InvalidTransitionError, type Device, type DevicePack, type PartStock, type SharedCase, type WarrantyClaim } from '../../../domain';
  import { useApp } from '../../../app/context.svelte';
  import { caseCode } from '../../../lib/format/caseCode';
  import { Badge, Banner, Button, Card, EmptyState, Icon, ListRow, Text, VerdictCard } from '../../../ui';
  import { applyAction, evidenceRows, requestMessage, statusLabels, verdict, type Action, type EvidenceRow } from './claim';

  const app = useApp();
  const session = app.session;

  let shared = $state.raw<SharedCase | null>(null);
  let claim = $state.raw<WarrantyClaim | null>(null);
  let device = $state.raw<Device | null>(null);
  let pack = $state.raw<DevicePack | null>(null);
  let stock = $state.raw<PartStock | null>(null);
  let ready = $state(false);
  let saving = $state(false);
  let failure = $state('');

  const rows = $derived(claim && device && pack ? evidenceRows(claim, device, pack, stock?.name) : []);
  const present = $derived(rows.filter(r => r.ok).length);
  const missing = $derived(rows.filter(r => !r.ok));
  const suggestion = $derived(claim ? verdict(claim, shared, rows) : null);
  const code = $derived(shared ? caseCode(shared) : '');
  const origin = $derived(claim?.check?.origin ?? shared?.decision?.origin);
  const open = $derived(claim?.status === 'submitted');
  const canDecide = $derived(open && session.can('claim.decide'));
  const canRequest = $derived(open && session.can('claim.request_info'));
  const decided = $derived(claim?.decision);

  $effect(() => {
    const id = app.activeCaseId;
    const repo = app.repo;
    ready = false;
    shared = claim = device = pack = stock = null;
    if (!id) { ready = true; return; }
    let offClaim = () => {};
    const offCase = repo.subscribeDoc('cases', id, async doc => {
      shared = doc;
      offClaim();
      const claimId = doc?.claimId;
      if (!doc || !claimId) { claim = null; ready = true; return; }
      offClaim = repo.subscribeDoc('claims', claimId, next => { claim = next; ready = true; });
      device = await repo.get('devices', doc.deviceId);
      pack = device && await repo.get('devicePacks', device.packId);
    });
    return () => { offCase(); offClaim(); };
  });

  $effect(() => {
    const part = claim?.failedPartKept?.partNumber;
    const networkId = claim?.networkId;
    stock = null;
    if (!part || !networkId) return;
    return app.repo.subscribe('partStock', { partNumber: part, location: 'warehouse', networkId }, docs => { stock = docs[0] ?? null; });
  });

  async function act(action: Action) {
    if (!claim || saving) return;
    saving = true;
    failure = '';
    try {
      await applyAction(app.repo, claim.id, {
        uid: session.uid, role: session.role.id, roleIds: [session.role.id], networkId: claim.networkId,
        technicianId: session.membership.technicianId,
        permissions: session.membership.permissions.filter(p => session.can(p)),
      }, action);
    } catch (e) {
      failure = e instanceof InvalidTransitionError ? 'This claim was already decided or returned.' : 'Decision not saved. Try again.';
    } finally {
      saving = false;
    }
  }

  function decide(status: 'accepted' | 'rejected' | 'unjustified') {
    if (!suggestion) return;
    const goodwill = status === 'accepted' && suggestion.suggested !== 'accepted';
    const reason = goodwill ? 'Goodwill: accepted outside warranty terms.'
      : `${suggestion.title.replace(/\.$/, '')}${suggestion.pdfPage ? ` (p. ${suggestion.pdfPage})` : ''}.`;
    void act({ kind: 'decide', status, reason, pdfPage: goodwill ? null : suggestion.pdfPage, quote: goodwill ? null : suggestion.quote });
  }

  function request(rowsToAsk: EvidenceRow[]) {
    const kinds = rowsToAsk.flatMap(r => r.request);
    void act({ kind: 'request', missing: kinds, message: requestMessage(kinds) });
  }

  function back(event: MouseEvent) {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    location.hash = '/network/queue';
  }
</script>

<section class="claim" aria-label="Warranty claim">
  <header>
    <div class="title">
      {#if shared}<Button variant="link" icon="back" href="#/network/queue" onclick={back}>Queue</Button>{/if}
      <Text as="h1" variant="title">{shared ? 'Claim · ' + code : 'Warranty claim'}</Text>
      {#if origin}<Badge {origin} />{/if}
      {#if claim && !open}<Badge tone={claim.status === 'accepted' ? 'success' : claim.status === 'needs_info' || claim.status === 'draft' ? 'attention' : 'danger'}>{statusLabels[claim.status]}</Badge>{/if}
    </div>
    {#if claim && suggestion && (canDecide || canRequest)}
      <div class="actions">
        {#if canDecide && suggestion.suggested !== 'accepted'}
          <Button variant="link" disabled={saving} onclick={() => decide('accepted')}>Accept goodwill</Button>
        {:else if canDecide}
          <Button variant="link" disabled={saving} onclick={() => decide('rejected')}>Reject claim</Button>
        {/if}
        {#if suggestion.suggested === 'needs_info'}
          {#if canRequest}
            <Button variant="primary" disabled={saving} onclick={() => request(missing)}>
              {missing.length ? `Request ${missing.length} missing ${missing.length === 1 ? 'item' : 'items'}` : 'Request evidence'}
            </Button>
          {/if}
        {:else if canDecide}
          <Button variant="primary" disabled={saving} onclick={() => decide(suggestion.suggested as 'accepted' | 'rejected' | 'unjustified')}>
            {suggestion.suggested === 'unjustified' ? 'Reject & send quote' : suggestion.suggested === 'rejected' ? 'Reject claim' : 'Accept claim'}
          </Button>
        {/if}
      </div>
    {/if}
  </header>

  {#if failure}
    <Banner kind="attention" title={failure} />
  {/if}

  {#if !ready}
    <p role="status">Loading claim…</p>
  {:else if !shared}
    <div><Button variant="link" href="#/network/queue">Open a claim from Cases &amp; claims</Button></div>
  {:else if !claim}
    <EmptyState title="No warranty claim for this case">
      {#snippet action()}<Button href="#/network/queue" onclick={back}>Back to queue</Button>{/snippet}
    </EmptyState>
  {:else}
    {#if claim.status === 'draft'}
      <Banner kind="info" title="The technician has not sent this claim yet" />
    {/if}
    <div class="split">
      <Card label="Evidence">
        <div class="stack">
          <Text as="h2" variant="eyebrow">Evidence · {present} of {rows.length}</Text>
          <Card tone="inset" padding="none">
            <div class="rows">
              {#each rows as row (row.key)}
                <ListRow compact title={row.label}>
                  {#snippet leading()}<Icon name={row.ok ? 'check' : 'x'} size={16} />{/snippet}
                  {#snippet trailing()}
                    {#if !row.ok && row.key === 'serial' && canRequest}
                      <Button variant="link" disabled={saving} onclick={() => request([row])}>Request →</Button>
                    {:else}
                      <Badge tone={row.tone}>{row.tag}</Badge>
                    {/if}
                  {/snippet}
                </ListRow>
              {/each}
            </div>
          </Card>
        </div>
      </Card>

      <Card label="Warranty terms">
        <div class="stack">
          {#if decided}
            <VerdictCard tone={decided.status === 'accepted' ? 'success' : 'stop'} label={statusLabels[decided.status]}
              title={decided.reason} detail={decided.quote ? `“${decided.quote}”` : undefined} />
          {:else if claim.status === 'needs_info'}
            <VerdictCard tone="attention" label="Returned" title={claim.infoRequests.at(-1)?.message ?? 'Evidence requested'} />
          {:else if suggestion}
            <VerdictCard tone={suggestion.tone} label={suggestion.label} title={suggestion.title}
              detail={suggestion.quote ? `“${suggestion.quote}”` : undefined} />
          {/if}
          {#if claim.failedPartKept}
            <Card tone="inset" padding="none">
              <ListRow title={stock?.name ?? claim.failedPartKept.partNumber}
                meta={stock ? `${stock.partNumber} · ${stock.priceEur} EUR` : claim.failedPartKept.partNumber}>
                {#snippet trailing()}
                  <Badge tone={stock?.qty ? 'success' : 'attention'}>{stock ? `${stock.qty} in stock` : 'Not stocked'}</Badge>
                {/snippet}
              </ListRow>
            </Card>
          {/if}
        </div>
      </Card>
    </div>
  {/if}
</section>

<style>
  .claim, .stack { display: grid; gap: var(--rb-s-5); min-width: 0; }
  .stack { gap: var(--rb-s-3); }
  header, .title, .actions { display: flex; align-items: center; flex-wrap: wrap; gap: var(--rb-s-3); }
  header { justify-content: space-between; padding-bottom: var(--rb-s-3); border-bottom: 1px solid var(--rb-line); }
  .actions { gap: var(--rb-s-4); }
  .rows { display: grid; padding: var(--rb-s-2) var(--rb-s-4); }
  .split { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); gap: var(--rb-s-5); align-items: start; }
  @media (min-width: 761px) {
    header { margin: calc(-1 * var(--rb-s-5)) calc(-1 * var(--rb-s-5)) 0; padding: var(--rb-s-3) var(--rb-s-5); }
  }
  @media (max-width: 1100px) { .split { grid-template-columns: minmax(0, 1fr); } }
</style>
