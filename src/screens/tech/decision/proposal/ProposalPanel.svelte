<script lang="ts">
  import type { ServiceDecision } from '../../../../domain';
  import { NO_CITATION } from '../../../../ai/decision/decide';
  import { Card, Text } from '../../../../ui';
  import { strings as copy } from './strings';

  let { decision, storedReason }: { decision: ServiceDecision; storedReason?: string } = $props();
  const stopped = $derived(decision.kind === 'stop' || decision.stopRuleIds.length > 0);
  const covered = $derived(decision.warranty.status === 'COVERED' && decision.warranty.quote && decision.warranty.pdfPage);
  const kind = $derived(stopped ? 'stop' : decision.kind === 'file_warranty_claim' && !covered ? 'escalate' : decision.kind);
  const reason = $derived(decision.kind === 'escalate' && typeof storedReason === 'string' &&
    storedReason.startsWith(NO_CITATION + ': ') ? storedReason.slice(NO_CITATION.length + 2) : null);
  function rejectionCause(reason: string) {
    if (reason === 'Unknown repair action.') return copy.unknownAction;
    if (reason === 'Unexpected repair action.') return copy.unexpectedAction;
    if (reason === 'No approved stop rule matched.') return copy.noStop;
    if (reason === 'the model quoted text that is not in the pack documentation.') return copy.citation;
    if (reason === 'A claim requires confirmed coverage.' || /^the model gave [A-Z_]+ without a confirmed clause\.$/.test(reason)) return copy.coverage;
    if (/^(authorization |qualification |action not approved)/.test(reason)) return copy.credentials;
    if (/^(Invalid |Disallowed control)/.test(reason)) return copy.invalidFields;
    return copy.other;
  }
</script>

<div class="panel">
  <Card label={copy.title}>
    <div class="comparison">
      <div>
        <Text as="h2" variant="eyebrow">{decision.origin === 'demo_fixture' ? copy.fixture : decision.origin === 'manual' ? copy.noModel : copy.proposed}</Text>
        <p>{decision.origin === 'manual' ? (stopped ? copy.stoppedFirst : copy.manual) : stopped ? copy.skipped : copy.unavailable}</p>
        {#if !stopped && decision.fieldActionId && kind === 'fix_on_site'}
          <p>{copy.action} · {decision.fieldActionId}</p>
        {/if}
        {#if !stopped && decision.warranty.quote && decision.warranty.status !== 'NEEDS_REVIEW'}
          <p>{copy.position} · {decision.warranty.status}</p>
        {/if}
        {#if !stopped && reason}<p>{copy.rejected} · {rejectionCause(reason)}</p>{/if}
      </div>
      <div>
        <Text as="h2" variant="eyebrow">{copy.decided}</Text>
        <p><strong>{copy[kind]}</strong></p>
        {#if stopped}
          {#each decision.stopRuleIds as id}<p>{copy.rule} · {id}</p>{/each}
        {:else}
          <p>{copy.warranty} · {decision.warranty.status}</p>
          {#if decision.warranty.quote && decision.warranty.pdfPage}
            <p>{copy.clause} · {copy.page(decision.warranty.pdfPage)}</p>
          {/if}
          {#if decision.docAnswer.citations.some(c => c.docId && c.pdfPage)}
            <Text variant="caption">{copy.pages}</Text>
            {#each decision.docAnswer.citations as citation}
              {#if citation.docId && citation.pdfPage}<p>{citation.docId} · {copy.page(citation.pdfPage)}</p>{/if}
            {/each}
          {/if}
        {/if}
      </div>
    </div>
  </Card>
</div>

<style>
  .panel { max-width: 40rem; margin: var(--rb-s-3) auto; }
  .comparison { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr)); gap: var(--rb-s-4); overflow-wrap: anywhere; }
  p { margin: var(--rb-s-1) 0 0; }
</style>
