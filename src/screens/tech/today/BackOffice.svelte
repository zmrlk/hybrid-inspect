<script lang="ts">
  import { onMount } from 'svelte';
  import { useApp } from '../../../app/context.svelte';
  import { summarizeDay, type BackofficeRun } from '../../../ai/backoffice/backoffice';
  import { Badge, Banner, Button, Card, CaseCard, ListRow, ShortcutTiles, Text } from '../../../ui';
  import { caseCode } from '../../../lib/format/caseCode';
  import { formatDate, t } from '../../../lib/i18n/index.svelte';
  import { loadDirectory, updateDirectory, type CustomerDirectory } from '../customers/directory';
  import { loadDemoVisit, localDate, openJobs, unpaidJobs } from '../job/jobs';
  import { selection } from '../job/selection';
  import { technicianCases } from '../messages/inbox';
  import { dayFacts, dayPlan, type PlanRow, type Reminder } from './backoffice';
  import { s } from './strings';

  let { networkVisits, onmaps, hasPlan = $bindable(false) }: { networkVisits: number; onmaps: (address: string) => void; hasPlan?: boolean } = $props();
  const app = useApp();
  let directory = $state.raw<CustomerDirectory | null>(null);
  let failed = $state(false);
  let summary = $state<BackofficeRun<string> | null>(null);
  let busy = $state(false);
  const today = localDate(new Date());

  onMount(() => { loadDirectory(app).then((d) => { directory = d; }, () => { failed = true; }); });

  const open = $derived(directory ? openJobs(directory) : []);
  const unpaid = $derived(directory ? unpaidJobs(directory) : []);
  const name = (id: string) => directory?.customers.find((c) => c.id === id)?.name;

  const cases = $derived(technicianCases(app.repo, app.technicianId));
  const sent = $derived(new Set(($cases ?? []).map((c) => c.id)));
  let replied = $state.raw<ReadonlySet<string>>(new Set());
  $effect(() => {
    const ids = (directory?.jobs ?? []).filter((j) => sent.has(j.caseId)).map((j) => j.caseId);
    const answered = new Set<string>();
    replied = new Set();
    const stops = ids.map((caseId) => app.repo.subscribe('messages', { caseId }, (messages) => {
      if (messages.some((m) => m.from.role.startsWith('net_'))) answered.add(caseId); else answered.delete(caseId);
      replied = new Set(answered);
    }));
    return () => stops.forEach((stop) => stop());
  });
  const plan = $derived(directory ? dayPlan(directory, today, { sent, replied }) : []);
  $effect(() => { hasPlan = plan.length > 0; });
  const first = $derived(plan[0]);
  // The first own job leads the day; its card shows how far the case got.
  const reached = { todo: 1, waiting: 4, replied: 5, unpaid: 5, paid: 6 } as const;
  const stepKeys = ['case.step.arrive', 'case.step.capture', 'case.step.check', 'case.step.leaves', 'case.step.decision', 'case.step.close'] as const;
  const steps = (state: PlanRow['state']) => stepKeys.map((key, i) => ({
    label: t(key), state: i < reached[state] ? 'done' as const : i === reached[state] ? 'current' as const : 'todo' as const,
  }));
  const when = (time: string) => time.includes('-') ? formatDate(time) : time;
  const tones = { todo: 'neutral', waiting: 'attention', replied: 'success', unpaid: 'danger', paid: 'success' } as const;
  const label = (state: PlanRow['state']) => ({ todo: s.todo, waiting: s.waitingNetwork, replied: s.replied, unpaid: s.toPay, paid: s.paid })[state];
  const remind = (r: Reminder) => r.kind === 'network' ? s.remindNetwork
    : r.kind === 'unpaid' ? s.remindUnpaid(r.amount) : s.remindNext(r.tomorrow ? null : r.date, r.reason);
  const openRow = (row: PlanRow) => go(row.state === 'unpaid' ? '#/tech/payment' : '#/tech/job', () => { selection.job = row.job.id; });

  function go(path: string, pick: () => void) {
    pick();
    location.hash = path;
  }

  async function demo() {
    const id = 'job_' + crypto.randomUUID();
    try {
      directory = await updateDirectory(app, (d) => loadDemoVisit(d, { job: id, case: crypto.randomUUID() }, new Date()));
      go('#/tech/job', () => { selection.job = id; });
    } catch {
      failed = true;
    }
  }

  async function summarize() {
    if (!directory || busy) return;
    busy = true;
    summary = await summarizeDay(dayFacts(directory, today, networkVisits, plan.filter((r) => r.state === 'waiting').map((r) => r.job)));
    busy = false;
  }
</script>

<section class="office" aria-label={s.backOffice}>
  <div class="heading">
    <Text as="h2" variant="title">{s.backOffice}</Text>
    {#if unpaid.length}<Badge tone="danger" text={s.unpaid(unpaid.length)} />{/if}
  </div>
  <ShortcutTiles label={s.backOffice} items={[
    { label: s.newJob, icon: 'plus', count: open.length, onclick: () => go('#/tech/job', () => { selection.newJob = { customerId: null }; }) },
    { label: s.addCustomer, icon: 'customers', onclick: () => go('#/tech/customers', () => { selection.addCustomer = true; }) },
    { label: s.loadDemo, icon: 'bolt', onclick: demo },
  ]} />
  {#if failed}<Banner kind="attention" title={s.loadFailed} />{/if}
  {#if first}
    <div onclickcapture={() => { selection.job = first.job.id; }}>
      <CaseCard caseId={caseCode({ id: first.job.caseId })} time={when(first.time)} model={first.job.device}
        serial={name(first.job.customerId) ?? ''} steps={steps(first.state)} href={first.state === 'unpaid' ? '#/tech/payment' : '#/tech/job'}
        next={first.state === 'paid' ? s.donePaid : label(first.state)} />
    </div>
  {/if}
  {#if plan.length}
    <Card padding="none">
      <ol class="plan" aria-label={s.dayPlan}>
        {#each plan as row (row.job.id)}
          <li>
            <ListRow title={row.job.device} meta={[when(row.time), name(row.job.customerId)].filter(Boolean).join(' · ')}
              onclick={() => openRow(row)}>
              {#snippet below()}{#each row.reminders as r, i (i)}<Badge tone={r.kind === 'unpaid' ? 'danger' : 'attention'} text={remind(r)} />{/each}{/snippet}
              {#snippet trailing()}<Badge tone={tones[row.state]} text={label(row.state)} />{/snippet}
            </ListRow>
            {#if row.address && row.place}
              <div class="place">
                <Text variant="caption" tone="muted">{row.address}</Text>
                <Button variant="link" size="touch" icon="pin" onclick={() => onmaps(row.address!)} aria-label={s.openPlace(row.place)}>{s.map}</Button>
              </div>
            {/if}
          </li>
        {/each}
      </ol>
    </Card>
  {/if}
  <Card label={s.summary}>
    <div class="heading"><Text variant="caption" tone="muted">{s.summary}</Text>{#if summary}<Badge origin={summary.origin} />{/if}</div>
    {#if busy}<p role="status">{s.working}</p>{:else if summary}<Text as="p" variant="body">{summary.data}</Text>{/if}
    {#if summary?.error && !busy}<Banner kind="no-model" title={s.manual(summary.error)} />{/if}
    <div class="row"><Button size="touch" icon="chip" disabled={busy || !directory} onclick={summarize}>{s.summarize}</Button></div>
  </Card>
</section>

<style>
  .office { display: grid; gap: var(--rb-s-3); min-width: 0; }
  .heading { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--rb-s-2); }
  .row { display: flex; flex-wrap: wrap; gap: var(--rb-s-2); }
  .plan { list-style: none; margin: 0; padding: 0; }
  .plan > li + li { border-top: 1px solid var(--rb-line); }
  .place { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--rb-s-2); padding: 0 var(--rb-s-4) var(--rb-s-1); overflow-wrap: anywhere; }
</style>
