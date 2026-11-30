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
      <div class="column">
        <Text as="h2" variant="eyebrow">{decision.origin === 'demo_fixture' ? copy.fixture : decision.origin === 'manual' ? copy.noModel : copy.proposed}</Text>
        <Text as="p" variant="body">{decision.origin === 'manual' ? (stopped ? copy.stoppedFirst : copy.manual) : stopped ? copy.skipped : copy.unavailable}</Text>
        {#if !stopped && decision.fieldActionId && kind === 'fix_on_site'}
          <Text as="p" variant="body">{copy.action} · <Text mono variant="body">{decision.fieldActionId}</Text></Text>
        {/if}
        {#if !stopped && decision.warranty.quote && decision.warranty.status !== 'NEEDS_REVIEW'}
          <Text as="p" variant="body">{copy.position} · <Text mono variant="body">{decision.warranty.status}</Text></Text>
        {/if}
        {#if !stopped && reason}<Text as="p" variant="body">{copy.rejected} · {rejectionCause(reason)}</Text>{/if}
      </div>
      <div class="column">
        <Text as="h2" variant="eyebrow">{copy.decided}</Text>
        <Text as="p" variant="bodyStrong">{copy[kind]}</Text>
        {#if stopped}
          {#each decision.stopRuleIds as id}<Text as="p" variant="body">{copy.rule} · <Text mono variant="body">{id}</Text></Text>{/each}
        {:else}
          <Text as="p" variant="body">{copy.warranty} · <Text mono variant="body">{decision.warranty.status}</Text></Text>
          {#if decision.warranty.quote && decision.warranty.pdfPage}
            <Text as="p" variant="body">{copy.clause} · {copy.page(decision.warranty.pdfPage)}</Text>
          {/if}
          {#if decision.docAnswer.citations.some(c => c.docId && c.pdfPage)}
            <Text variant="caption">{copy.pages}</Text>
            {#each decision.docAnswer.citations as citation}
              {#if citation.docId && citation.pdfPage}<Text as="p" variant="body"><Text mono variant="body">{citation.docId}</Text> · {copy.page(citation.pdfPage)}</Text>{/if}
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
  .column { display: grid; align-content: start; gap: var(--rb-s-1); }
</style>
