<script lang="ts">
  import { untrack } from 'svelte';
  import type { AppSession } from '../../../app/context.svelte';
  import type { Repository } from '../../../data/repository';
  import type { DraftStore } from '../../../lib/drafts/activeCaseDraft';
  import { Badge, Banner, Button, Card, CaseCard, CheckItem, Field, ListRow, SegmentedControl, Sheet, type StepState } from '../../../ui';
  import { createVisitFlow } from './flow.svelte';
  import { closeOutcomes, outcomeLabels, type FailedPart, type VisitData } from './visit';

  let { data, repo, session, drafts }: { data: VisitData; repo: Repository; session: AppSession; drafts: DraftStore } = $props();
  const flow = untrack(() => createVisitFlow(data, repo, session, drafts));
  const form = flow.form;
  let open = $state(false);
  let report = $state.raw<ReturnType<typeof flow.preview> | null>(null);
  const locations: { value: FailedPart; label: string }[] = [
    { value: 'unrecorded', label: 'Not recorded' }, { value: 'discarded', label: 'Discarded' }, { value: 'van', label: 'Kept in van' },
    { value: 'site', label: 'Kept on site' }, { value: 'returned', label: 'Returned' },
  ];
  // Short codes exist only for the published demo cases; other cases show their repository ID.
  const demoCodes: Record<string, string> = { case_hp_0001: 'C-2284', case_es_0002: 'C-2288', case_ip_0003: 'C-2291' };
  const steps: { label: string; state: StepState }[] = ['Arrive', 'Capture', 'Check', 'Leaves', 'Decision', 'Close']
    .map((label, i) => ({ label, state: i < 5 ? 'done' : 'current' }));

  const shared = $derived(flow.data.shared);
  const time = $derived(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })
    .format(new Date(flow.data.visit.arrivedAt ?? flow.data.visit.plannedStart)));
  const outcomes = $derived(flow.completed && flow.data.visit.outcome ? [flow.data.visit.outcome] : closeOutcomes);
  const chosen = $derived(flow.completed ? flow.data.visit.outcome : form.outcome);

  function failedPartNote(text: string, evidence: string | null) {
    return evidence === 'failed_part_kept' && flow.claim?.evidence.failed_part_kept.note === 'Failed part discarded.' ? 'Failed part discarded.' : text;
  }
</script>

<article aria-label="Close visit">
  <header class="top">
    <Button variant="link" size="touch" href="#/tech/decision" icon="back">Back</Button>
    {#if flow.completed}<Badge tone="success">Closed</Badge>
    {:else if flow.editable && form.outcome}<Badge tone="success">Ready</Badge>{/if}
  </header>

  <CaseCard caseId={demoCodes[shared.id] ?? shared.id} {time} model={shared.payload.card.equipment ?? data.device.model}
    serial={flow.data.device.serialNumber} {steps} />

  <h1>{flow.completed ? 'Visit closed' : 'Close visit'}</h1>

  {#if flow.editable || flow.completed}
    {#each outcomes as outcome (outcome)}
      <CheckItem label={outcomeLabels[outcome]} checked={chosen === outcome} disabled={flow.busy || flow.completed}
        onchange={(checked) => { form.outcome = checked ? outcome : null; }} />
    {/each}
  {:else}
    <Banner kind="attention" title="This visit is not on site." />
  {/if}

  {#if flow.completed}
    {#each flow.data.visit.partsUsed as part}
      <Card padding="none"><ListRow title={part.partNumber}>
        {#snippet trailing()}<Badge tone="success">{part.qty} from {part.from} · Restock</Badge>{/snippet}
      </ListRow></Card>
    {/each}
  {:else if flow.editable}
    {#each flow.data.van as part (part.id)}
      {@const used = form.quantities[part.id] ?? 0}
      <Card padding="none"><ListRow title={part.name + ' (' + part.partNumber + ')'} onclick={part.qty > 0 && !flow.busy
        ? () => { form.quantities[part.id] = used ? 0 : 1; } : undefined}>
        {#snippet trailing()}
          {#if used}<Badge tone="success">{used} from van · Restock</Badge>
          {:else if part.qty}<Badge>{part.qty} in van</Badge>
          {:else}<Badge tone="attention">0 in van · Order</Badge>{/if}
        {/snippet}
      </ListRow></Card>
    {/each}
  {/if}
  {#each flow.data.deliveries as shipment (shipment.id)}
    <Card padding="none"><ListRow title={shipment.partNumber + ' × ' + shipment.qty + ' · ' + shipment.status} /></Card>
  {/each}

  <Card padding="none"><ListRow title="Customer PDF" onclick={() => { report = flow.preview(); open = true; }}>
    {#snippet trailing()}<Badge>Stays on phone</Badge>{/snippet}
  </ListRow></Card>

  {#if flow.editable && !flow.data.claim}
    <CheckItem label="Prepare a claim draft" checked={form.withClaim} disabled={flow.busy} onchange={(checked) => { form.withClaim = checked; }} />
  {/if}
  {#if flow.showDisposition}
    <SegmentedControl label="Removed part" options={locations} bind:value={form.disposition} />
    {#if ['van', 'site', 'returned'].includes(form.disposition)}
      <Field label="Retained part number" bind:value={form.partNumber} disabled={flow.busy} mono />
    {/if}
  {/if}
  {#if flow.claim}
    <Card label="Warranty claim">
      <div class="pair"><strong>Warranty claim</strong><Badge tone={flow.claim.status === 'submitted' ? 'success' : 'neutral'}>{flow.claim.status}</Badge></div>
      {#if flow.gaps.length}<ul>{#each flow.gaps as gap}<li>{failedPartNote(gap.text, gap.evidence)}</li>{/each}</ul>{/if}
    </Card>
    {#if flow.canSend && !form.editingEvidence}<Button variant="link" onclick={flow.editEvidence}>Edit removed part</Button>{/if}
  {:else if flow.completed}<p class="muted">No claim attached.</p>{/if}

  {#if flow.error}<Banner kind="stop" title={flow.error} />{/if}

  {#if flow.editable}
    <Button variant="primary" size="touch" block onclick={flow.save} disabled={flow.busy}>Close visit</Button>
  {:else if form.editingEvidence}
    <Button variant="primary" size="touch" block onclick={flow.saveEvidence} disabled={flow.busy}>Save evidence</Button>
  {:else if flow.canSend}
    {#if flow.gaps.length}
      <CheckItem label="Send this claim with the listed evidence missing" checked={form.consent} disabled={flow.busy}
        onchange={(checked) => { form.consent = checked; }} />
    {/if}
    <Button variant="primary" size="touch" block onclick={flow.submit} disabled={flow.busy || !flow.canSubmit}>Send warranty claim</Button>
  {/if}
</article>

<Sheet bind:open title="Customer report">
  {#if report}{#await report}<p role="status">Preparing report…</p>{:then result}
    <Badge origin={result.origin} /><p>{result.summary}</p>
    {#each result.technical.parts as part}<p>{part.qty} × {part.name} · {part.partNumber}</p>{/each}
    {#each [result.contact.name, result.contact.address, result.contact.phone, result.contact.email].filter(Boolean) as detail}<p>{detail}</p>{/each}
  {:catch}<Banner kind="stop" title="Could not prepare the report." />{/await}{/if}
</Sheet>

<style>
  article { display: grid; gap: var(--rb-s-3); min-width: 0; }
  .top, .pair { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-2); }
  h1 { font: var(--rb-t-title); margin-top: var(--rb-s-2); }
  ul { margin: var(--rb-s-2) 0 0; padding-left: var(--rb-s-5); display: grid; gap: var(--rb-s-1); }
  .muted { color: var(--rb-ink-muted); }
</style>
