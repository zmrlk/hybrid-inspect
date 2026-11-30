<script lang="ts">
  import { draftCustomerMessage } from '../../../ai/backoffice/backoffice';
  import type { Customer } from '../../../domain';
  import type { AiOrigin } from '../../../lib/contracts';
  import { formatDate, locale } from '../../../lib/i18n/index.svelte';
  import { Badge, Banner, Button, Card, Field, Text } from '../../../ui';
  import type { Job } from '../customers/directory';
  import { money } from '../job/jobs';
  import { s } from './strings';

  let { job, customer }: { job: Job; customer: Customer | null | undefined } = $props();

  let text = $state('');
  let origin = $state<AiOrigin | null>(null);
  let manualReason = $state('');
  let busy = $state(false);
  let copied = $state(false);

  /** Sentences computed by code from the job; the only material the local model may rewrite. */
  function facts(): string[] {
    const work = (job.note.split('\n').map(line => line.trim()).find(line => line && line !== job.device) ?? job.fault).trim().slice(0, 160).replace(/[.!?\s]+$/, '');
    return [
      customer ? s.msgGreeting(customer.name) : s.msgGreetingPlain,
      s.msgDone(job.device, work),
      job.payment.status === 'paid' ? s.msgPaid(money(job.payment.amountEur)) : '',
      job.followUp ? s.msgNext(formatDate(job.followUp.date), job.followUp.reason) : s.msgNoNext,
      s.msgThanks,
    ].filter(Boolean);
  }

  async function draft() {
    if (busy) return;
    busy = true;
    copied = false;
    const run = await draftCustomerMessage(facts(), locale() === 'pl' ? 'Polish' : 'English');
    text = run.data;
    origin = run.origin;
    manualReason = run.error ?? '';
    busy = false;
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch { copied = false; }
  }

  const sms = $derived(customer?.phone ? `sms:${encodeURIComponent(customer.phone)}?body=${encodeURIComponent(text)}` : undefined);
  const mail = $derived(customer?.email ? `mailto:${encodeURIComponent(customer.email)}?subject=${encodeURIComponent(s.msgSubject(job.device))}&body=${encodeURIComponent(text)}` : undefined);
</script>

<section aria-label={s.messageTitle}>
  <Button size="touch" icon="chip" disabled={busy} onclick={draft}>{text ? s.redraftMessage : s.draftMessage}</Button>
  {#if busy}<span role="status"><Text variant="caption" tone="muted">{s.drafting}</Text></span>{/if}
  {#if text && !busy}
    <Card label={s.messageTitle}>
      <div class="stack">
        <div class="label"><Text as="h2" variant="caption" tone="muted">{s.messageTitle}</Text>{#if origin}<Badge {origin} />{/if}</div>
        {#if manualReason}<Banner kind="no-model" title={s.messageManual} />{/if}
        <Field label={s.messageText} bind:value={text} multiline oninput={() => { origin = 'manual'; copied = false; }} />
        <Text as="p" variant="caption" tone="muted">{s.messageLocal}</Text>
        <div class="row">
          <Button size="touch" onclick={copy}>{copied ? s.copied : s.copyMessage}</Button>
          {#if sms}<Button size="touch" href={sms}>{s.openSms}</Button>{/if}
          {#if mail}<Button size="touch" href={mail}>{s.openMail}</Button>{/if}
        </div>
      </div>
    </Card>
  {/if}
</section>

<style>
  section, .stack { display: grid; gap: var(--rb-s-3); min-width: 0; }
  .label { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--rb-s-2); }
  .row { display: flex; flex-wrap: wrap; gap: var(--rb-s-2); }
</style>
