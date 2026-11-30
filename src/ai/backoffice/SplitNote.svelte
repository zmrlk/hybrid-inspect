<script lang="ts">
  import { useApp } from '../../app/context.svelte';
  import { Badge, Banner, Button, Field, Text } from '../../ui';
  import { openCaptureDraft } from '../../screens/tech/capture/draft';
  import { updateJob } from '../../screens/tech/job/jobs';
  import type { Job } from '../../screens/tech/customers/directory';
  import type { JobStore } from '../../screens/tech/job/jobScreen.svelte';
  import { emptySplit, privateKeys, splitNote, technicalCard, technicalKeys, withSplit, type Split } from './split';
  import { s } from './splitStrings';

  type LocalJob = Job & { visitSplit?: { fields: Split; sourceNote: string; origin: 'on_device' | 'manual' } };
  let { job, store, note }: { job: LocalJob; store: JobStore; note: string } = $props();
  const app = useApp();
  let data = $state({ ...emptySplit });
  let source = $state<string | null>(null);
  let origin = $state<'manual' | 'on_device'>('manual');
  let busy = $state(false);
  let failed = $state(false);
  let extracted = $state<string[]>([]);
  const customer = $derived(store.customer(job.customerId));
  const card = $derived(technicalCard(data, [...extracted, customer?.name ?? '', customer?.address ?? '', customer?.phone ?? '', customer?.email ?? '']));

  function reopen() {
    const saved = job.visitSplit;
    if (!saved || saved.sourceNote !== note) return;
    data = { ...saved.fields };
    extracted = privateKeys.map(key => saved.fields[key]);
    origin = saved.origin;
    source = note;
    failed = false;
  }

  async function start() {
    const input = note;
    busy = true;
    failed = false;
    try {
      const result = await splitNote(input);
      extracted = privateKeys.map(key => result.data[key]);
      data = { ...result.data };
      origin = result.origin;
      source = input;
    } finally { busy = false; }
  }

  async function confirmSplit() {
    if (!card || source !== note || busy) return;
    busy = true;
    failed = false;
    const reviewed = card;
    const visitSplit = { fields: { ...data }, sourceNote: note, origin };
    try {
      const saved = await store.save(directory => updateJob(directory, job.id, current => ({ ...current, visitSplit })));
      if (!saved) {
        failed = true;
        return;
      }
      const { draft: initial } = await openCaptureDraft(job.caseId, app.drafts);
      const path = await navigator.locks.request('capture:' + job.caseId, async () => {
        const stored = await app.drafts.load(job.caseId);
        if (!stored && initial.rawPhoto) throw new Error('The case was removed during review.');
        const draft = stored ?? initial;
        // Preserve the material of an existing photo review. Approval rechecks the edited card.
        await app.drafts.save({ ...draft, site: null, card: withSplit(draft.card, reviewed, Boolean(draft.deviceId)),
          note: draft.rawPhoto ? draft.note : technicalKeys.map(k => reviewed[k]).filter(Boolean).join('\n'),
          updatedAt: new Date().toISOString() });
        if (draft.maskedExport && draft.review && draft.visitId && draft.deviceId && draft.workOrderId) return '/tech/approve';
        return draft.rawPhoto ? '/tech/check' : '/tech/capture';
      });
      app.openCase(job.caseId);
      location.hash = path;
    } catch {
      failed = true;
    } finally {
      busy = false;
    }
  }
</script>

{#if job.visitSplit && source !== note}
  <Text as="h3" variant="bodyStrong">{s.private}</Text>
  {#each privateKeys as key}
    {#if job.visitSplit.fields[key]}<Text as="p" variant="body">{s[key]} · {job.visitSplit.fields[key]}</Text>{/if}
  {/each}
  {#if job.visitSplit.sourceNote === note}<div><Button size="touch" onclick={reopen}>{s.reopen}</Button></div>{/if}
{/if}
<div><Button size="touch" icon="chip" disabled={busy || !note.trim()} onclick={start}>{s.split}</Button></div>
{#if busy}<Text as="p" variant="body">{s.working}</Text>{/if}
{#if source !== null && source === note}
  <div><Badge {origin} /></div>
  {#if origin === 'manual'}<Text as="p" variant="body">{s.manual}</Text>{/if}
  <Text as="h3" variant="bodyStrong">{s.private}</Text>
  {#each privateKeys as key}
    <Field label={s[key]} bind:value={data[key]} disabled={busy} oninput={() => origin = 'manual'} />
  {/each}
  <Text as="h3" variant="bodyStrong">{s.network}</Text>
  {#each technicalKeys as key}
    <Field label={s[key]} bind:value={data[key]} disabled={busy} oninput={() => origin = 'manual'} />
  {/each}
  {#if !card}<Banner kind="stop" title={s.blocked} />{/if}
  <div><Button size="touch" disabled={busy || !card || !technicalKeys.some(k => data[k].trim())} onclick={confirmSplit}>{s.confirm}</Button></div>
{/if}
{#if failed}<Banner kind="stop" title={s.failed} />{/if}
