<script lang="ts">
  import { strings as s } from './strings';
  import { t } from '../../../lib/i18n/index.svelte';
  import { untrack } from 'svelte';
  import type { AppSession } from '../../../app/context.svelte';
  import type { Repository } from '../../../data/repository';
  import type { DraftStore } from '../../../lib/drafts/activeCaseDraft';
  import { Text, Badge, Banner, Button, Card, CaseCard, CheckItem, Field, ListRow, SegmentedControl, Sheet, type StepState } from '../../../ui';
  import { caseCode } from '../../../lib/format/caseCode';
  import { createVisitFlow } from './flow.svelte';
  import { closeOutcomes, outcomeLabels, type FailedPart, type VisitData } from './visit';

  let { data, repo, session, drafts }: { data: VisitData; repo: Repository; session: AppSession; drafts: DraftStore } = $props();
  const flow = untrack(() => createVisitFlow(data, repo, session, drafts));
  const form = flow.form;
  let open = $state(false);
  let report = $state.raw<ReturnType<typeof flow.preview> | null>(null);
  const locations: { value: FailedPart; label: string }[] = $derived([
    { value: 'unrecorded', label: s.partUnknown }, { value: 'discarded', label: s.partDiscarded }, { value: 'van', label: s.partVan },
    { value: 'site', label: s.partSite }, { value: 'returned', label: s.partReturned },
  ]);
  const steps: { label: string; state: StepState }[] = $derived((['case.step.arrive', 'case.step.capture', 'case.step.check', 'case.step.leaves', 'case.step.decision', 'case.step.close'] as const)
    .map((key, i) => ({ label: t(key), state: i < 5 ? 'done' : 'current' })));

  const shared = $derived(flow.data.shared);
  const time = $derived(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })
    .format(new Date(flow.data.visit.arrivedAt ?? flow.data.visit.plannedStart)));
  const outcomes = $derived(flow.completed && flow.data.visit.outcome ? [flow.data.visit.outcome] : closeOutcomes);
  const chosen = $derived(flow.completed ? flow.data.visit.outcome : form.outcome);

  function failedPartNote(text: string, evidence: string | null) {
    return evidence === 'failed_part_kept' && flow.claim?.evidence.failed_part_kept.note === 'Failed part discarded.' ? s.discardedNote : text;
  }
</script>

<article aria-label={s.closeVisit}>
  <header class="top">
    <Button variant="link" size="touch" href="#/tech/decision" icon="back">{s.back}</Button>
    {#if flow.completed}<Badge tone="success">{s.closed}</Badge>
    {:else if flow.editable && form.outcome}<Badge tone="success">{s.ready}</Badge>{/if}
  </header>

  <CaseCard caseId={caseCode(shared)} {time} model={shared.payload.card.equipment ?? data.device.model}
    serial={flow.data.device.serialNumber} {steps} />

  <div class="title"><Text as="h1" variant="title">{flow.completed ? s.visitClosed : s.closeVisit}</Text></div>

  {#if flow.editable || flow.completed}
    {#each outcomes as outcome (outcome)}
      <CheckItem label={outcomeLabels[outcome]} checked={chosen === outcome} disabled={flow.busy || flow.completed}
        onchange={(checked) => flow.chooseOutcome(checked ? outcome : null)} />
    {/each}
  {:else}
    <Banner kind="attention" title={s.notOnSite} />
  {/if}

  {#if flow.completed}
    {#each flow.data.visit.partsUsed as part}
      <Card padding="none"><ListRow title={part.partNumber}>
        {#snippet trailing()}<Badge tone="success">{s.usedStock(part.qty, s[part.from])}</Badge>{/snippet}
      </ListRow></Card>
    {/each}
  {:else if flow.editable}
    {#each flow.data.van as part (part.id)}
      {@const used = form.quantities[part.id] ?? 0}
      <Card padding="none"><ListRow title={part.name + ' (' + part.partNumber + ')'} onclick={part.qty > 0 && !flow.busy
        ? () => { form.quantities[part.id] = used ? 0 : 1; } : undefined}>
        {#snippet trailing()}
          {#if used}<Badge tone="success">{s.usedStock(used, s.van)}</Badge>
          {:else if part.qty}<Badge>{s.vanStock(part.qty)}</Badge>
          {:else}<Badge tone="attention">{s.orderStock}</Badge>{/if}
        {/snippet}
      </ListRow></Card>
    {/each}
  {/if}
  {#each flow.data.deliveries as shipment (shipment.id)}
    <Card padding="none"><ListRow title={shipment.partNumber + ' × ' + shipment.qty + ' · ' + (shipment.status === 'requested' ? s.requested : s.shipped)} /></Card>
  {/each}

  <Card padding="none"><ListRow title={s.customerPdf} onclick={() => { report = flow.preview(); open = true; }}>
    {#snippet trailing()}<Badge tone="solid">{s.localOnly}</Badge>{/snippet}
  </ListRow></Card>

  {#if flow.editable && !flow.data.claim && shared.decision?.kind === 'file_warranty_claim'}
    <CheckItem label={s.prepareClaim} checked={form.withClaim} disabled={flow.busy} onchange={(checked) => { form.withClaim = checked; }} />
  {/if}
  {#if flow.showDisposition}
    <SegmentedControl label={s.removedPart} options={locations} bind:value={form.disposition} />
    {#if ['van', 'site', 'returned'].includes(form.disposition)}
      <Field label={s.partNumber} bind:value={form.partNumber} disabled={flow.busy} mono />
    {/if}
  {/if}
  {#if flow.claim}
    <Card label={s.claimTitle}>
      <div class="pair"><strong>{s.claimTitle}</strong><Badge tone={flow.claim.status === 'submitted' ? 'success' : 'neutral'}>{s[flow.claim.status === 'needs_info' ? 'needsInfo' : flow.claim.status]}</Badge></div>
      {#if flow.gaps.length}<ul>{#each flow.gaps as gap}<li>{failedPartNote(gap.text, gap.evidence)}</li>{/each}</ul>{/if}
    </Card>
    {#if flow.canSend && !form.editingEvidence}<Button variant="link" onclick={flow.editEvidence}>{s.editPart}</Button>{/if}
  {:else if flow.completed}<Text as="p" variant="body" tone="muted">{s.noClaim}</Text>{/if}

  {#if flow.error}<Banner kind="stop" title={flow.error} />{/if}

  {#if flow.editable}
    <Button variant="primary" size="touch" block onclick={flow.save} disabled={flow.busy}>{s.closeVisit}</Button>
  {:else if form.editingEvidence}
    <Button variant="primary" size="touch" block onclick={flow.saveEvidence} disabled={flow.busy}>{s.saveEvidence}</Button>
  {:else if flow.canSend}
    {#if flow.gaps.length}
      <CheckItem label={s.sendConsent} checked={form.consent} disabled={flow.busy}
        onchange={(checked) => { form.consent = checked; }} />
    {/if}
    <Button variant="primary" size="touch" block onclick={flow.submit} disabled={flow.busy || !flow.canSubmit}>{s.sendClaim}</Button>
  {/if}
</article>

<Sheet bind:open title={s.reportTitle}>
  {#if report}{#await report}<p role="status">{s.reportLoading}</p>{:then result}
    <Badge origin={result.origin} /><p>{result.summary}</p>
    {#each result.technical.parts as part}<p>{part.qty} × {part.name} · {part.partNumber}</p>{/each}
    {#each [result.contact.name, result.contact.address, result.contact.phone, result.contact.email].filter(Boolean) as detail}<p>{detail}</p>{/each}
  {:catch}<Banner kind="stop" title={s.reportError} />{/await}{/if}
</Sheet>

<style>
  article { display: grid; gap: var(--rb-s-3); min-width: 0; }
  .top, .pair { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-2); }
  .title { margin-top: var(--rb-s-2); }
  ul { margin: var(--rb-s-2) 0 0; padding-left: var(--rb-s-5); display: grid; gap: var(--rb-s-1); }
</style>
