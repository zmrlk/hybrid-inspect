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
  const rows = $derived(claim ? Object.entries(claim.evidence) : []);
  const missing = $derived(record.decision?.missingEvidence ?? []);
</script>

{#if claim || missing.length}
  <Card label="Claim evidence">
    <div class="summary">
      <h2>Claim evidence</h2>
      {#if claim}<Badge tone={rows.every(([, e]) => e.present) ? 'success' : 'attention'}>{rows.filter(([, e]) => e.present).length} of {rows.length}</Badge>{/if}
    </div>
    {#each rows as [key, item]}
      <div class="evidence"><Icon name={item.present ? 'check' : 'alert'} label={item.present ? 'Present' : 'Missing'} size={16} />{key.replaceAll('_', ' ')}</div>
    {:else}
      {#each missing as item}<p>{item.replaceAll('_', ' ')}</p>{/each}
    {/each}
  </Card>
{/if}

<style>
  .summary, .evidence { display: flex; align-items: center; gap: var(--rb-s-2); }
  .summary { justify-content: space-between; margin-bottom: var(--rb-s-2); }
  h2 { margin: 0; font: var(--rb-t-caption); color: var(--rb-ink-muted); text-transform: uppercase; }
  .evidence { font: var(--rb-t-body); }
</style>
