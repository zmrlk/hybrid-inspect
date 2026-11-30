<script lang="ts">
  import { onMount } from 'svelte';
  import { useApp } from '../../../app/context.svelte';
  import type { AiOrigin } from '../../../lib/contracts';
  import { Badge, Button, Card, EmptyState, ListRow, Text } from '../../../ui';
  import ReplyText from '../../network/case/ReplyText.svelte';
  import { caseMessages, technicianCases } from '../messages/inbox';
  import { createJobStore } from '../job/jobScreen.svelte';
  import { money, quoteTotal } from '../job/jobs';
  import { formatDate } from '../../../lib/i18n/index.svelte';
  import { selection } from '../job/selection';
  import { paymentText } from '../job/strings';
  import { replyOutcome, templateSummary, visitSummary, type ReportFacts } from './report';
  import { s } from './strings';

  const app = useApp();
  const store = createJobStore(app);
  onMount(() => {
    // The job id in the address keeps the report open after a reload or from a bookmark.
    const id = new URLSearchParams(location.hash.split('?')[1] ?? '').get('job');
    if (id) store.pick(id);
    store.load();
  });

  const job = $derived(store.job);
  // The card of the case on this device names the fault when neither the job nor a shared case does.
  const draftSymptom = $derived(job ? app.drafts.load(job.caseId).then(draft => draft?.card.symptom ?? '', () => '') : Promise.resolve(''));
  let localSymptom = $state('');
  $effect(() => { const pending = draftSymptom; pending.then(symptom => { if (pending === draftSymptom) localSymptom = symptom; }); });
  const customer = $derived(job && store.customer(job.customerId));
  const device = $derived(job && store.directory?.devices.find(row => row.id === job.deviceId));
  const cases = $derived(technicianCases(app.repo, app.technicianId));
  const submitted = $derived($cases?.find(record => record.id === job?.caseId));
  const conversation = $derived(caseMessages(app.repo, submitted?.id));
  const reply = $derived(($conversation ?? []).filter(m => m.from.role.startsWith('net_')).at(-1));
  const facts = $derived<ReportFacts | null>(job ? {
    device: device ? `${device.manufacturer ?? ''} ${device.model}`.trim() : job.device,
    serial: device?.serialNumber || submitted?.payload.card.serialNumber || null,
    fault: submitted?.payload.card.symptom || job.fault || localSymptom,
    outcome: reply ? replyOutcome(reply.text) : submitted?.payload.card.nextStep ?? '',
    payment: paymentText(job),
  } : null);

  let written = $state<{ jobId: string; text: string; origin: AiOrigin } | null>(null);
  let writing = $state(false);
  const summary = $derived(written && written.jobId === job?.id ? written : facts && job ? { jobId: job.id, text: templateSummary(facts), origin: 'manual' as const } : null);

  async function write() {
    if (!facts || !job || writing) return;
    const jobId = job.id;
    writing = true;
    const result = await visitSummary(facts);
    written = { jobId, text: result.data, origin: result.origin };
    writing = false;
  }
</script>

{#if store.failed || (store.directory && !job)}
  <Text as="h1" variant="display">{s.title}</Text>
  <EmptyState title={s.noJob} />
{:else if !job || !facts}
  <p role="status">{s.loading}</p>
{:else}
  <article class="report" aria-label={s.title}>
    <header>
      <Text as="h1" variant="display">{s.title}</Text>
      <Text as="p" variant="caption" tone="muted">{formatDate(new Date(job.payment.status === 'paid' ? job.payment.paidAt : job.createdAt))}</Text>
    </header>

    {#if customer}
      <Card padding="none" label={s.customer}>
        <ListRow title={customer.name} meta={s.customer} />
        {#if customer.address}<ListRow title={customer.address} />{/if}
        {#if customer.phone}<ListRow title={customer.phone} />{/if}
      </Card>
    {/if}

    <Card padding="none" label={s.device}>
      <ListRow title={facts.device} meta={facts.serial ? `${s.serial} · ${facts.serial}` : undefined} />
      {#if facts.fault}<ListRow title={facts.fault} />{/if}
    </Card>

    {#if reply || facts.outcome}
      <section>
        <Text as="h2" variant="caption" tone="muted">{s.work}</Text>
        {#if reply}<ReplyText text={reply.text} />{:else}<Text as="p" variant="body">{facts.outcome}</Text>{/if}
      </section>
    {/if}

    {#if job.quote.length}
      <Card padding="none" label={s.items}>
        {#each job.quote as line (line.itemId)}
          <ListRow title={line.label} meta={`${line.qty} × ${money(line.unitEur)}`} />
        {/each}
        <ListRow title={s.total} meta={money(quoteTotal(job.quote))} />
      </Card>
    {/if}

    <section>
      <Text as="h2" variant="caption" tone="muted">{s.payment}</Text>
      <Text as="p" variant="bodyStrong">{facts.payment}</Text>
    </section>

    {#if summary}
      <section>
        <div class="label"><Text as="h2" variant="caption" tone="muted">{s.summary}</Text><Badge origin={summary.origin} /></div>
        <Text as="p" variant="body">{summary.text}</Text>
      </section>
    {/if}

    <section class="signature">
      <Text as="h2" variant="caption" tone="muted">{s.signature}</Text>
      <div class="line"></div>
    </section>

    <Text as="p" variant="caption" tone="muted">{s.local}</Text>

    <div class="actions">
      <Button size="touch" icon="chip" disabled={writing} onclick={write}>{writing ? s.writing : s.write}</Button>
      <Button variant="primary" size="touch" onclick={() => window.print()}>{s.print}</Button>
      <Button variant="link" size="touch" icon="back" onclick={() => { selection.job = job.id; location.hash = '#/tech/job'; }}>{s.back}</Button>
    </div>
  </article>
{/if}

<style>
  .report, section { display: grid; gap: var(--rb-s-3); min-width: 0; }
  .report { max-width: 64ch; margin-inline: auto; gap: var(--rb-s-4); }
  header, .label { display: flex; align-items: baseline; justify-content: space-between; gap: var(--rb-s-2); }
  .signature .line { height: var(--rb-s-7); border-bottom: 1px solid var(--rb-ink); }
  .actions { display: flex; flex-wrap: wrap; gap: var(--rb-s-2); }
  @media print {
    :global(body *) { visibility: hidden; }
    .report, .report :global(*) { visibility: visible; }
    .report { position: absolute; inset: 0 0 auto 0; max-width: none; }
    .actions { display: none; }
  }
</style>
