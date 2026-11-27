<script lang="ts">
  import { untrack } from 'svelte';
  import type { DraftStore } from '../../../lib/drafts/activeCaseDraft';
  import type { AppSession } from '../../../app/context.svelte';
  import type { VisitReport } from '../../../ai/visit-report/report';
  import type { Repository } from '../../../data/repository';
  import type { VisitOutcome } from '../../../domain';
  import { Badge, Banner, Button, Field, Sheet } from '../../../ui';
  import { assessedDraft, draftClaim, loadVisit, localReport, missingEvidence, outcomeLabels, type FailedPart, type VisitData } from './visit';
  import { completeVisit, saveDraftEvidence, sendClaim } from './save';

  let { data, repo, session, drafts }: { data: VisitData; repo: Repository; session: AppSession; drafts: DraftStore } = $props();
  let current = $state.raw(untrack(() => data));
  let outcome = $state<VisitOutcome | null>(null);
  let quantities = $state<Record<string, number>>({});
  let withClaim = $state(untrack(() => !!data.claim || data.shared.decision?.kind === 'file_warranty_claim'));
  let disposition = $state<FailedPart>(untrack(() => data.claim?.failedPartKept?.keptAt ??
    (data.claim?.evidence.failed_part_kept.note === 'Failed part discarded.' ? 'discarded' : 'unrecorded')));
  let partNumber = $state(untrack(() => data.claim?.failedPartKept?.partNumber ?? ''));
  let editingEvidence = $state(false);
  let consent = $state(false);
  let busy = $state(false);
  let error = $state('');
  let moreOutcomes = $state(false);
  let reportOpen = $state(false);
  let report = $state.raw<Promise<VisitReport> | null>(null);
  const completed = $derived(current.visit.status === 'completed');
  const editable = $derived(current.visit.status === 'on_site' && current.order.status === 'in_progress' && session.can('case.capture'));
  const lines = $derived(current.van.filter((s) => quantities[s.id] > 0)
    .map((s) => ({ partNumber: s.partNumber, qty: quantities[s.id], from: 'van' as const })));
  const showDisposition = $derived((editable && withClaim && !current.claim) || editingEvidence);
  const claim = $derived(showDisposition ?
    draftClaim(current, disposition, partNumber, session.role.id, current.visit.arrivedAt ?? current.visit.plannedStart) : current.claim);
  const numberMissing = $derived(showDisposition && ['van', 'site', 'returned'].includes(disposition) && !partNumber.trim());
  const gaps = $derived(claim ? missingEvidence(current, claim) : []);
  const canSend = $derived(completed && current.claim?.status === 'draft' && session.can('claim.submit'));
  const locations: [FailedPart, string][] = [
    ['unrecorded', 'Not recorded'], ['discarded', 'Discarded'], ['van', 'Kept in van'], ['site', 'Kept on site'], ['returned', 'Returned'],
  ];

  function preview() {
    report = localReport(current, completed ? current.visit : { outcome, partsUsed: lines }, drafts);
    reportOpen = true;
  }

  async function reload() {
    const next = await loadVisit(repo, current.shared.id, session.membership.technicianId, session.membership.networkId);
    if (!next) throw new Error('The visit is no longer available.');
    current = next;
  }

  async function save() {
    if (busy || !editable) return;
    error = '';
    if (!outcome) { error = 'Choose the visit outcome before saving.'; return; }
    if (numberMissing) {
      error = 'Enter the number of the retained part.'; return;
    }
    busy = true;
    try {
      const draft = withClaim && !current.claim && claim ? await assessedDraft(current, claim) : null;
      await completeVisit(repo, current, outcome, lines, draft);
      await reload();
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'Could not confirm the save. Try again.';
    } finally { busy = false; }
  }

  function editEvidence() {
    disposition = current.claim?.failedPartKept?.keptAt ??
      (current.claim?.evidence.failed_part_kept.note === 'Failed part discarded.' ? 'discarded' : 'unrecorded');
    partNumber = current.claim?.failedPartKept?.partNumber ?? '';
    editingEvidence = true;
    consent = false;
  }

  async function saveEvidence() {
    if (busy || !canSend || !editingEvidence || !claim) return;
    error = '';
    if (numberMissing) { error = 'Enter the number of the retained part.'; return; }
    busy = true;
    try {
      await saveDraftEvidence(repo, current, session, await assessedDraft(current, claim));
      await reload();
      editingEvidence = false;
    } catch {
      error = 'Could not save the evidence. Reopen the visit to review the latest draft.';
    } finally { busy = false; }
  }

  async function submit() {
    if (busy || !canSend || !current.claim || (gaps.length && !consent)) return;
    busy = true;
    error = '';
    try {
      await sendClaim(repo, current, session, consent);
      consent = false;
      await reload();
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'Could not send the claim. Try again.';
      consent = false;
    } finally { busy = false; }
  }
</script>

<article class="visit">
  <header>
    <Button href="#/tech/case" variant="link">Back to case</Button>
    <h1>{completed ? 'Visit completed' : 'Complete visit'}</h1>
    <p>{current.shared.payload.card.equipment ?? current.device.model} · <span class="serial">{current.device.serialNumber}</span></p>
  </header>

  <div class="columns">
    <section class="details">
      {#if completed}
        <h2>Visit outcome</h2>
        {#if current.visit.outcome}<strong>{outcomeLabels[current.visit.outcome]}</strong>{/if}
      {:else if editable}
        <fieldset disabled={busy}>
          <legend>Visit outcome</legend>
          <div class="choices">
            {#each Object.entries(outcomeLabels) as [id, label], index}
              {#if index < 2 || moreOutcomes || outcome === id}
                <label class="choice"><input type="radio" name="outcome" value={id} bind:group={outcome} />{label}</label>
              {/if}
            {/each}
          </div>
          <button class="more" aria-expanded={moreOutcomes} onclick={() => moreOutcomes = !moreOutcomes}>{moreOutcomes ? 'Fewer outcomes' : 'Other outcomes'}</button>
        </fieldset>
      {:else}
        <Banner kind="attention" title="Visit cannot be completed">The visit must be on site with its work order in progress.</Banner>
      {/if}

      <section>
        <h2>Parts from your van</h2>
        {#if completed}
          {#each current.visit.partsUsed as line}
            <div class="row"><span>{current.van.find((s) => s.partNumber === line.partNumber)?.name ?? line.partNumber}<small>{line.partNumber} · {line.from}</small></span><strong>× {line.qty}</strong></div>
          {:else}<p>No parts used.</p>{/each}
        {:else}
          {#each current.van as part (part.id)}
            <div class="row"><div><strong>{part.name}</strong><small>{part.partNumber} · {part.qty - (quantities[part.id] ?? 0)} {quantities[part.id] ? 'left after use' : 'in van'}</small></div>
              <div class="quantity">
                <button aria-label={'Use one fewer ' + part.name} disabled={!editable || busy || !quantities[part.id]} onclick={() => quantities[part.id]--}>−</button>
                <output aria-label={'Quantity of ' + part.name}>{quantities[part.id] ?? 0}</output>
                <button aria-label={'Use one more ' + part.name} disabled={!editable || busy || (quantities[part.id] ?? 0) >= part.qty} onclick={() => quantities[part.id] = (quantities[part.id] ?? 0) + 1}>+</button>
              </div>
            </div>
          {:else}<p>No matching parts in your van.</p>{/each}
        {/if}
        <h3>Next delivery</h3>
        {#each current.deliveries as shipment}
          <p>{shipment.partNumber} × {shipment.qty} · {shipment.status}</p>
        {:else}<p>No pending delivery for this work order.</p>{/each}
      </section>
      <div class="row"><div><strong>Customer report</strong><small>Prepared on this device</small></div>
        <Button variant="link" size="touch" onclick={preview}>Preview</Button>
      </div>
    </section>

    <aside>
      <h2>Warranty claim</h2>
      {#if editable && !current.claim}
        <label class="toggle"><input type="checkbox" bind:checked={withClaim} disabled={busy} />Prepare a claim draft</label>
      {/if}
      {#if canSend && !editingEvidence}
        <Button variant="link" onclick={editEvidence}>Edit removed part</Button>
      {/if}
      {#if showDisposition}
        <fieldset disabled={busy}><legend>Removed part</legend>
          <div class="locations">{#each locations as [value, label]}
            <label><input type="radio" name="disposition" {value} bind:group={disposition} />{label}</label>
          {/each}</div>
        </fieldset>
        {#if ['van','site','returned'].includes(disposition)}<Field label="Retained part number" bind:value={partNumber} disabled={busy} />{/if}
      {/if}
      {#if (withClaim || completed) && claim}
        {#if completed}<Badge>{claim.status === 'draft' ? 'Draft' : claim.status.replaceAll('_', ' ')}</Badge>{/if}
        {#if gaps.length}
          <h3>Missing evidence ({gaps.length})</h3>
          <ul>{#each gaps as gap}<li>{gap.evidence === 'failed_part_kept' && claim.evidence.failed_part_kept.note === 'Failed part discarded.' ? 'Failed part discarded.' : gap.text}</li>{/each}</ul>
        {:else}<p>All required evidence is recorded.</p>{/if}
        {#if canSend && !editingEvidence && gaps.length}
          <label class="toggle"><input type="checkbox" bind:checked={consent} disabled={busy} />Send this claim with the listed evidence missing</label>
        {/if}
      {:else if completed}<p>No claim attached.</p>{/if}
      {#if editingEvidence}
        <Button size="touch" variant="primary" block disabled={busy} onclick={saveEvidence}>Save evidence</Button>
      {:else if completed && canSend}<Button size="touch" variant="primary" block disabled={busy || (gaps.length > 0 && !consent)} onclick={submit}>Send warranty claim</Button>{/if}
    </aside>
  </div>
  {#if editable}
    <div class="dock">
      {#if error}<Banner kind="stop" title={error} />{/if}
      <Button size="touch" variant="primary" block disabled={busy} onclick={save}>{busy ? 'Saving…' : 'Complete visit'}</Button>
    </div>
  {:else if error}<Banner kind="stop" title={error} />{/if}
</article>

<Sheet bind:open={reportOpen} title="Customer report">
  {#if report}
    {#await report}<p role="status">Preparing report…</p>
    {:then result}
      <Badge origin={result.origin} />
      <p>{result.summary}</p>
      {#if result.date}<small>{new Date(result.date).toLocaleDateString('en-GB', { dateStyle: 'long' })}</small>{/if}
      {#if result.technical.outcome}<strong>{outcomeLabels[result.technical.outcome]}</strong>{/if}
      {#each result.technical.parts as part}<p>{part.qty} × {part.name} · {part.partNumber}</p>{/each}
      {#if result.contact.name}<strong>{result.contact.name}</strong>{/if}
      {#each [result.contact.address, result.contact.phone, result.contact.email].filter(Boolean) as detail}<p>{detail}</p>{/each}
    {:catch}<Banner kind="stop" title="Could not prepare the report" />{/await}
  {/if}
</Sheet>

<style>
  .visit { max-width: 64rem; margin: 0 auto; min-width: 0; color: var(--rb-ink); font: var(--rb-t-body); overflow-wrap: anywhere; }
  header, section, aside, fieldset { min-width: 0; }
  header { padding-bottom: var(--rb-s-5); border-bottom: 1px solid var(--rb-line); }
  h1, h2, h3, p, fieldset, legend { margin: 0; padding: 0; }
  h1 { font: var(--rb-t-display); margin: var(--rb-s-2) 0; }
  h2, legend { font: var(--rb-t-lead); }
  h3, strong { font: var(--rb-t-body-strong); }
  h3 { margin-top: var(--rb-s-4); }
  p, small { color: var(--rb-ink-muted); }
  small { display: block; font: var(--rb-t-caption); }
  .serial { display: inline-block; font-variant-numeric: tabular-nums; max-width: 100%; }
  .more { border: 0; background: transparent; color: var(--rb-ink-muted); min-height: var(--rb-hit); text-decoration: underline; cursor: pointer; font: var(--rb-t-body); }
  .columns { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: var(--rb-s-7); padding: var(--rb-s-5) 0; }
  .details, aside { display: grid; align-content: start; gap: var(--rb-s-4); }
  fieldset { border: 0; }
  .choices { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--rb-s-2); margin-top: var(--rb-s-2); }
  label { display: flex; align-items: center; gap: var(--rb-s-2); min-height: var(--rb-hit); cursor: pointer; }
  input { flex: none; accent-color: var(--rb-ink); }
  .choice { padding: var(--rb-s-2) var(--rb-s-3); border: 1px solid var(--rb-line); border-radius: var(--rb-r-sm); background: var(--rb-surface); }
  .choice:has(:checked) { box-shadow: inset 0 0 0 1px var(--rb-ink); border-color: var(--rb-ink); }
  .locations { display: flex; flex-wrap: wrap; gap: 0 var(--rb-s-4); }
  .row { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-2); padding: var(--rb-s-2) 0; border-bottom: 1px solid var(--rb-line); }
  .quantity { display: inline-flex; align-items: center; gap: var(--rb-s-1); font-variant-numeric: tabular-nums; }
  .quantity button { width: var(--rb-hit); height: var(--rb-hit); border-radius: var(--rb-r-pill); background: var(--rb-surface); color: var(--rb-ink); border: 1px solid var(--rb-line); font: var(--rb-t-lead); }
  button:disabled { opacity: .5; }
  button:active, .choice:active { background: var(--rb-surface-strong); }
  input:focus-visible, button:focus-visible { outline: 2px solid var(--rb-focus); outline-offset: 2px; }
  ul { margin: 0; padding-inline-start: var(--rb-s-5); }
  .dock { max-width: 32rem; margin-left: auto; display: grid; gap: var(--rb-s-2); background: var(--rb-bg); padding: var(--rb-s-2) 0; }
  @media (max-width: 760px) {
    .dock { position: sticky; bottom: var(--rb-nav-h); max-width: none; }
    .dock::after { content: ""; position: absolute; inset: 100% 0 auto; height: var(--rb-nav-h); background: var(--rb-bg); pointer-events: none; }
    .columns { grid-template-columns: minmax(0, 1fr); gap: var(--rb-s-5); }
    .choices { grid-template-columns: minmax(0, 1fr); }
  }
  @media (prefers-reduced-motion: reduce) { * { scroll-behavior: auto; } }
</style>
