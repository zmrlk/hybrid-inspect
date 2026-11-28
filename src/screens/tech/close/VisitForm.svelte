<script lang="ts">
  import { untrack } from 'svelte';
  import type { AppSession } from '../../../app/context.svelte';
  import type { Repository } from '../../../data/repository';
  import type { DraftStore } from '../../../lib/drafts/activeCaseDraft';
  import { Badge, Sheet } from '../../../ui';
  import { createVisitFlow } from './flow.svelte';
  import { outcomeLabels, type FailedPart, type VisitData } from './visit';

  let { data, repo, session, drafts }: { data: VisitData; repo: Repository; session: AppSession; drafts: DraftStore } = $props();
  const flow = untrack(() => createVisitFlow(data, repo, session, drafts));
  const form = flow.form;
  let open = $state(false);
  let report = $state.raw<ReturnType<typeof flow.preview> | null>(null);
  const locations: [FailedPart, string][] = [
    ['unrecorded', 'Not recorded'], ['discarded', 'Discarded'], ['van', 'Kept in van'], ['site', 'Kept on site'], ['returned', 'Returned'],
  ];
</script>

<a href="#/tech/case">Back to case</a>
<h1>{flow.completed ? 'Visit completed' : 'Complete visit'}</h1>
<p>{data.shared.payload.card.equipment ?? data.device.model} · {data.device.serialNumber}</p>
{#if flow.completed}
  {#if flow.data.visit.outcome}<p>{outcomeLabels[flow.data.visit.outcome]}</p>{/if}
  {#each flow.data.visit.partsUsed as part}<p>{part.partNumber} × {part.qty} · {part.from}</p>{/each}
{:else if flow.editable}
  <fieldset disabled={flow.busy}><legend>Visit outcome</legend>
    {#each Object.entries(outcomeLabels) as [id, label]}
      <label><input type="radio" name="outcome" value={id} bind:group={form.outcome} />{label}</label>
    {/each}
  </fieldset>
  <fieldset disabled={flow.busy}><legend>Parts from your van</legend>
    {#each flow.data.van as part}
      <p>{part.name} · {part.partNumber} · {part.qty} in van
        <button aria-label={'Use one fewer ' + part.name} disabled={!form.quantities[part.id]} onclick={() => form.quantities[part.id]--}>−</button>
        <output>{form.quantities[part.id] ?? 0}</output>
        <button aria-label={'Use one more ' + part.name} disabled={(form.quantities[part.id] ?? 0) >= part.qty} onclick={() => form.quantities[part.id] = (form.quantities[part.id] ?? 0) + 1}>+</button>
      </p>
    {:else}<p>No matching parts in your van.</p>{/each}
  </fieldset>
{:else}<p>This visit is not on site.</p>{/if}
<h2>Next delivery</h2>
{#each flow.data.deliveries as shipment}<p>{shipment.partNumber} × {shipment.qty} · {shipment.status}</p>
{:else}<p>No pending delivery for this work order.</p>{/each}
<h2>Customer report</h2>
<button onclick={() => { report = flow.preview(); open = true; }}>Preview</button>
<h2>Warranty claim</h2>
{#if flow.editable && !flow.data.claim}
  <label><input type="checkbox" bind:checked={form.withClaim} disabled={flow.busy} />Prepare a claim draft</label>
{/if}
{#if flow.canSend && !form.editingEvidence}<button onclick={flow.editEvidence}>Edit removed part</button>{/if}
{#if flow.showDisposition}
  <fieldset disabled={flow.busy}><legend>Removed part</legend>
    {#each locations as [value, label]}<label><input type="radio" name="disposition" {value} bind:group={form.disposition} />{label}</label>{/each}
    {#if ['van', 'site', 'returned'].includes(form.disposition)}<label>Retained part number <input bind:value={form.partNumber} /></label>{/if}
  </fieldset>
{/if}
{#if flow.claim}
  <p>{flow.claim.status}</p>
  {#if flow.gaps.length}<h3>Missing evidence</h3>
    <ul>{#each flow.gaps as gap}<li>{gap.evidence === 'failed_part_kept' && flow.claim.evidence.failed_part_kept.note === 'Failed part discarded.' ? 'Failed part discarded.' : gap.text}</li>{/each}</ul>
  {/if}
{:else if flow.completed}<p>No claim attached.</p>{/if}
{#if flow.error}<p role="alert">{flow.error}</p>{/if}
{#if flow.editable}<button onclick={flow.save} disabled={flow.busy}>Complete visit</button>
{:else if form.editingEvidence}<button onclick={flow.saveEvidence} disabled={flow.busy}>Save evidence</button>
{:else if flow.canSend}
  {#if flow.gaps.length}<label><input type="checkbox" bind:checked={form.consent} />Send this claim with the listed evidence missing</label>{/if}
  <button onclick={flow.submit} disabled={flow.busy || !flow.canSubmit}>Send warranty claim</button>
{/if}
<Sheet bind:open title="Customer report">
  {#if report}{#await report}<p>Preparing report…</p>{:then result}
    <Badge origin={result.origin} /><p>{result.summary}</p>
    {#each result.technical.parts as part}<p>{part.qty} × {part.name} · {part.partNumber}</p>{/each}
    {#each [result.contact.name, result.contact.address, result.contact.phone, result.contact.email].filter(Boolean) as detail}<p>{detail}</p>{/each}
  {:catch}<p role="alert">Could not prepare the report.</p>{/await}{/if}
</Sheet>
