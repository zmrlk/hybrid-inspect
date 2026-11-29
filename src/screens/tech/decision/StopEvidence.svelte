<script lang="ts">
  import { evidenceLabel } from './presentation';
  import { s } from './strings';
  import type { Repository } from '../../../data/repository';
  import type { SharedCase } from '../../../domain';
  import { Text, Badge, Card, Icon } from '../../../ui';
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
      { label: s.reportedInTime, present: e.reported_within_deadline.present },
      { label: s.serviceVerified, present: e.service_in_time.present && e.commissioning_record.present && e.serial_matches_card.present },
      { label: s.failureEvidence, present: e.nameplate_photo.present && e.failure_description.present },
      { label: s.purchaseProof, present: e.purchase_proof.present },
      { label: s.partKept, present: e.failed_part_kept.present },
    ];
  });
  const missing = $derived(record.decision?.missingEvidence ?? []);
</script>

{#if claim || missing.length}
  <Card label={s.claimEvidence}>
    <div class="summary">
      <Text as="h2" variant="eyebrow">{s.claimEvidence}</Text>
      {#if claim}<Badge tone={rows.every(r => r.present) ? 'success' : 'attention'}>{s.progress(rows.filter(r => r.present).length, rows.length)}</Badge>{/if}
    </div>
    {#each rows as item}
      <div class="evidence"><Icon name={item.present ? 'check' : 'alert'} label={item.present ? s.present : s.missing} size={16} /><Text variant="caption">{item.label}</Text></div>
    {:else}
      {#each missing as item}<p>{evidenceLabel(item)}</p>{/each}
    {/each}
  </Card>
{/if}

<style>
  .summary, .evidence { display: flex; align-items: center; gap: var(--rb-s-2); }
  .summary { justify-content: space-between; margin-bottom: var(--rb-s-2); }
  .evidence { padding-block: var(--rb-s-1); }
</style>
