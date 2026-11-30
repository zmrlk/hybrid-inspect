<script lang="ts">
  import { s as deviceStrings } from '../customers/strings';
  import { startDeviceCapture } from '../capture/draft';
  import { technicianCases, caseMessages } from '../messages/inbox';
  import { strings as inbox } from '../messages/strings';
  import { untrack } from 'svelte';
  import SplitNote from '../../../ai/backoffice/SplitNote.svelte';
  import { useApp } from '../../../app/context.svelte';
  import { CATALOG, draftNote, priceLines, quoteFromCatalog, suggestFollowUp, validFollowUpDate } from '../../../ai/backoffice/backoffice';
  import type { AiOrigin } from '../../../lib/contracts';
  import { Badge, Banner, Button, Card, Field, ListRow, Sheet, StickyAction, Text } from '../../../ui';
  import type { Job } from '../customers/directory';
  import { localDate, money, quoteTotal, updateJob } from './jobs';
  import type { JobStore } from './jobScreen.svelte';
  import { selection } from './selection';
  import { paymentText, s } from './strings';

  let { store, job }: { store: JobStore; job: Job } = $props();
  const app = useApp();

  const cases = $derived(technicianCases(app.repo, app.technicianId));
  const submitted = $derived($cases?.find(record => record.id === job.caseId));
  const conversation = $derived(caseMessages(app.repo, submitted?.id));
  const replies = $derived(($conversation ?? []).filter(m => m.from.role.startsWith('net_')));
  const customer = $derived(store.customer(job.customerId));
  let revision = $state(0);
  $effect(() => app.drafts.subscribe(() => { revision += 1; }));
  const draft = $derived.by(() => {
    void revision;
    return Promise.all([app.drafts.load(job.caseId), app.drafts.isApproved(job.caseId)])
      .catch(() => [null, false] as const);
  });
  // The view is keyed by job id; edits start from the stored values and are saved back explicitly.
  let note = $state(untrack(() => job.note));
  let followDate = $state(untrack(() => job.followUp?.date ?? ''));
  let followReason = $state(untrack(() => job.followUp?.reason ?? ''));
  let picking = $state(false);
  let busy = $state<'' | 'note' | 'quote' | 'next'>('');
  let manual = $state<Record<string, string>>({});
  let approvalError = $state('');
  let captureFailed = $state(false);
  let dateError = $state('');
  let noteTimer: ReturnType<typeof setTimeout> | undefined;

  const change = (edit: (j: Job) => Job) => store.save((d) => updateJob(d, job.id, edit));

  function typeNote() {
    void app.drafts.withdraw(job.caseId).catch(() => { approvalError = s.saveFailed; });
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => change((j) => ({ ...j, note, noteOrigin: j.noteOrigin === 'on_device' && j.note !== note ? 'manual' : j.noteOrigin })), 400);
  }

  async function openCase(path: string) {
    const device = store.directory?.devices.find(row => row.id === job.deviceId);
    if (device) {
      try { await startDeviceCapture(job.caseId, app.drafts, device); }
      catch { captureFailed = true; return; }
    }
    app.openCase(job.caseId);
    location.hash = path;
  }

  async function ai<T>(kind: 'note' | 'quote' | 'next', task: () => Promise<{ data: T; origin: AiOrigin; error: string | null }>, apply: (data: T, origin: AiOrigin) => Promise<unknown>) {
    if (busy) return;
    busy = kind;
    const result = await task();
    manual = { ...manual, [kind]: result.error ?? '' };
    await apply(result.data, result.origin);
    busy = '';
  }

  async function runNote() {
    const card = (await draft)[0]?.card ?? null;
    await ai('note', () => draftNote({ device: job.device, fault: job.fault, card, jottings: note }), async (text, origin) => {
      if (note !== text) {
        try { await app.drafts.withdraw(job.caseId); }
        catch { approvalError = s.saveFailed; return; }
      }
      note = text;
      await change((j) => ({ ...j, note: text, noteOrigin: origin }));
    });
  }

  const runQuote = () => ai('quote', () => quoteFromCatalog({ device: job.device, fault: job.fault, note }),
    (lines, origin) => change((j) => ({ ...j, quote: lines, quoteOrigin: origin })));

  const runNext = () => ai('next', () => suggestFollowUp(note || job.fault, localDate(new Date())), async (next, origin) => {
    followDate = next?.date ?? '';
    followReason = next?.reason ?? '';
    dateError = '';
    await change((j) => ({ ...j, followUp: next ? { ...next, origin } : null }));
  });

  function addItem(id: string) {
    picking = false;
    const lines = priceLines([...job.quote.map((l) => ({ id: l.itemId, qty: l.qty })), { id, qty: 1 }]);
    void change((j) => ({ ...j, quote: lines, quoteOrigin: j.quoteOrigin ?? 'manual' }));
  }

  async function saveNext() {
    dateError = '';
    if (!followDate.trim()) { await change((j) => ({ ...j, followUp: null })); return; }
    if (!validFollowUpDate(followDate.trim(), localDate(new Date()))) { dateError = s.dateInvalid; return; }
    const edited = job.followUp?.date !== followDate.trim() || job.followUp?.reason !== followReason.trim();
    await change((j) => ({ ...j, followUp: { date: followDate.trim(), reason: followReason.trim() || s.nextVisit, origin: edited ? 'manual' : j.followUp!.origin } }));
  }
</script>

<header class="head">
  <Text as="h1" variant="display">{job.device}</Text>
  <Badge text={job.kind === 'offer' ? s.offer : s.workOrder} />
</header>
{#if customer}
  <Card padding="none" label={s.customer}>
    <ListRow title={customer.name} meta={job.scheduledAt?.replace('T', ' ')} />
    {#if customer.address}<ListRow title={customer.address} meta={s.address} />{/if}
    {#if customer.phone}<ListRow title={customer.phone} meta={s.phone} />{/if}
  </Card>
{/if}
{#if job.fault}<Text as="p" variant="body">{job.fault}</Text>{/if}
{#if approvalError}<Banner kind="stop" title={approvalError} />{/if}
{#if store.error}<Banner kind="stop" title={store.error} />{/if}

<section>
  <Text as="h2" variant="caption" tone="muted">{s.photo}</Text>
  {#if submitted}
    <Card label={s.networkCase}>
      <Text as="h3" variant="bodyStrong">{s.networkCase}</Text>
      <ListRow title={submitted.payload.device.model ?? job.device} meta={submitted.payload.card.symptom ?? undefined} />
      {#each replies as reply (reply.id)}<Text as="p" variant="body">{reply.text}</Text>{:else}<Text as="p" variant="caption">{s.awaitingNetwork}</Text>{/each}
      <Button variant="link" onclick={() => { app.openCase(job.caseId); location.hash = '#/tech/messages'; }}>{inbox.title}</Button>
    </Card>
  {:else}
  {#await draft then [current, approved]}
    <Card padding="none">
      {#if current?.card.equipment || current?.card.symptom}
        <ListRow title={current.card.equipment ?? job.device} meta={[current.card.serialNumber, current.card.symptom].filter(Boolean).join(' · ')} />
      {:else}
        <p class="empty">{s.noPhoto}</p>
      {/if}
    </Card>
    {#if current}<span role="status"><Badge tone={approved ? 'success' : 'neutral'}>{approved ? s.exportApproved : s.approvalNeeded}</Badge></span>{/if}
    {#if captureFailed}<Banner kind="attention" title={deviceStrings.openFailed} />{/if}
    <div class="row">
      <Button size="touch" icon="camera" onclick={() => openCase('/tech/capture')}>{current?.rawPhoto ? s.openCheck : s.takePhoto}</Button>
    </div>
  {/await}
  {/if}
</section>

<section>
  <div class="label"><Text as="h2" variant="caption" tone="muted">{s.note}</Text>{#if job.noteOrigin}<Badge origin={job.noteOrigin} />{/if}</div>
  <Field label={s.noteText} bind:value={note} multiline oninput={typeNote} />
  <SplitNote {job} {note} {store} />
  <div class="row"><Button size="touch" icon="chip" disabled={!!busy} onclick={runNote}>{s.draftNote}</Button></div>
  {#if busy === 'note'}<p role="status">{s.working}</p>{:else if manual.note}<Banner kind="no-model" title={s.manual(manual.note)} />{/if}
</section>

<section>
  <div class="label"><Text as="h2" variant="caption" tone="muted">{s.quote}</Text>{#if job.quoteOrigin}<Badge origin={job.quoteOrigin} />{/if}</div>
  <Card padding="none">
    {#each job.quote as line (line.itemId)}
      <ListRow title={line.label} meta={s.line(line.qty, money(line.unitEur))}>
        {#snippet trailing()}
          <span class="amount">{money(Math.round(line.unitEur * 100) * line.qty / 100)}</span>
          <Button variant="link" size="touch" aria-label={s.remove + ': ' + line.label}
            onclick={() => change((j) => ({ ...j, quote: j.quote.filter((l) => l.itemId !== line.itemId), quoteOrigin: 'manual' }))}>{s.remove}</Button>
        {/snippet}
      </ListRow>
    {:else}
      <p class="empty">{s.noQuote}</p>
    {/each}
    <ListRow title={s.total} trailingStrong>{#snippet trailing()}<span class="amount">{money(quoteTotal(job.quote))}</span>{/snippet}</ListRow>
  </Card>
  <div class="row">
    <Button size="touch" icon="chip" disabled={!!busy} onclick={runQuote}>{s.quoteFromCatalog}</Button>
    <Button size="touch" variant="link" icon="plus" onclick={() => picking = true}>{s.addItem}</Button>
  </div>
  {#if busy === 'quote'}<p role="status">{s.working}</p>{:else if manual.quote}<Banner kind="no-model" title={s.manual(manual.quote)} />{/if}
</section>

<section>
  <div class="label"><Text as="h2" variant="caption" tone="muted">{s.nextVisit}</Text>{#if job.followUp}<Badge origin={job.followUp.origin} />{/if}</div>
  <Field label={s.date} bind:value={followDate} mono error={dateError || undefined} />
  <Field label={s.reason} bind:value={followReason} />
  <div class="row">
    <Button size="touch" icon="chip" disabled={!!busy} onclick={runNext}>{s.suggestNext}</Button>
    <Button size="touch" onclick={saveNext}>{s.saveNext}</Button>
  </div>
  {#if busy === 'next'}<p role="status">{s.working}</p>{:else if manual.next}<Banner kind="no-model" title={s.manual(manual.next)} />{:else if manual.next === '' && !job.followUp}<p>{s.noNext}</p>{/if}
</section>

<section>
  <Text as="h2" variant="caption" tone="muted">{s.payment}</Text>
  <Text as="p" variant="bodyStrong">{paymentText(job)}</Text>
  <StickyAction label={s.takePayment} onclick={() => { selection.job = job.id; location.hash = '#/tech/payment'; }} />
</section>

<Sheet bind:open={picking} title={s.priceList}>
  {#each CATALOG as item (item.id)}
    <ListRow title={item.label} onclick={() => addItem(item.id)}>{#snippet trailing()}<span class="amount">{money(item.unitEur)}</span>{/snippet}</ListRow>
  {/each}
</Sheet>

<style>
  section { display: grid; gap: var(--rb-s-3); min-width: 0; }
  .head, .label { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--rb-s-2); }
  .row { display: flex; flex-wrap: wrap; gap: var(--rb-s-2); }
  .empty { margin: 0; padding: var(--rb-s-3) var(--rb-s-4); }
  .amount { font-variant-numeric: tabular-nums; white-space: nowrap; }
</style>
