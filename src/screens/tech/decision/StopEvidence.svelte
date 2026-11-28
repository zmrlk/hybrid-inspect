<script lang="ts">
  import type { Repository } from '../../../data/repository';
  import type { SharedCase } from '../../../domain';
  import { Badge, Card, Icon } from '../../../ui';
  import { watchRecord } from './record.svelte';

  let { repository, record }: { repository: Repository; record: SharedCase } = $props();
  const stored = watchRecord(() => repository, 'claims', () => record.claimId);
  const claim = $derived(stored.current?.technicianId === record.technicianId
    && stored.current.workOrderId === record.workOrderId && stored.current.deviceId === record.deviceId
    && stored.current.caseIds.includes(record.id) ? stored.current : null);

  const rows = $derived.by(() => {
    if (!claim) return [];
    const e = claim.evidence;
    return [
      { label: 'Reported within deadline', present: e.reported_within_deadline.present },
      { label: 'Service history & serial verified', present: e.service_in_time.present && e.commissioning_record.present && e.serial_matches_card.present },
      { label: 'Nameplate & failure description', present: e.nameplate_photo.present && e.failure_description.present },
      { label: 'Purchase proof', present: e.purchase_proof.present },
      { label: 'Failed part kept', present: e.failed_part_kept.present },
    ];
  });
  const missing = $derived(record.decision?.missingEvidence ?? []);
</script>

{#if claim || missing.length}
  <Card label="Claim evidence">
    <div class="summary">
      <h2>Claim evidence</h2>
      {#if claim}<Badge tone={rows.every(r => r.present) ? 'success' : 'attention'}>{rows.filter(r => r.present).length} of {rows.length}</Badge>{/if}
    </div>
    {#each rows as item}
      <div class="evidence"><Icon name={item.present ? 'check' : 'alert'} label={item.present ? 'Present' : 'Missing'} size={16} />{item.label}</div>
    {:else}
      {#each missing as item}<p>{item.replaceAll('_', ' ')}</p>{/each}
    {/each}
  </Card>
{/if}

<style>
  .summary, .evidence { display: flex; align-items: center; gap: var(--rb-s-2); }
  .summary { justify-content: space-between; margin-bottom: var(--rb-s-2); }
  h2 { margin: 0; font: var(--rb-t-caption); color: var(--rb-ink-muted); text-transform: uppercase; }
  .evidence { font: var(--rb-t-caption); padding-block: var(--rb-s-1); }
</style>
