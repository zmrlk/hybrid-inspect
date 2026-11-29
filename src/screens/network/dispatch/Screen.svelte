<script lang="ts">
  import { caseLink, openCase } from '../caseLink';
  import { tick } from 'svelte';
  import { useApp } from '../../../app/context.svelte';
  import { locale } from '../../../lib/i18n/index.svelte';
  import { Badge, Banner, Button, Card, EmptyState, Field, ListRow, NumberSafeText, OptionList, SegmentedControl, Sheet, Text } from '../../../ui';
  import {
    authorized, bestTechnician, canPlanVisit, hashParams, load, openDispatch, slots, validate,
    type DispatchView, type NewOrder, type OrderRow,
  } from './dispatch';
  import { label, strings as s } from './strings';

  const app = useApp();
  let dispatch = $state<ReturnType<typeof openDispatch>>();
  $effect(() => {
    const current = openDispatch(app);
    dispatch = current;
    return () => current.dispose();
  });
  const view = $derived($dispatch);
  const canCreate = $derived(app.session.can('workorder.create'));
  const canAssign = $derived(app.session.can('workorder.assign') && app.session.can('visit.plan'));

  let params = $state(hashParams());
  $effect(() => {
    const sync = () => { params = hashParams(); };
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  });
  const technicianFilter = $derived(params.get('technician'));

  const when = (iso: string) => new Date(iso).toLocaleString(locale() === 'pl' ? 'pl-PL' : 'en-GB',
    { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const code = (id: string) => id.toUpperCase().replaceAll('_', '-');
  const now = new Date();
  const choices = slots(now);
  const slotOptions = $derived(choices.map(value => ({ value, label: when(value) })));

  const rows = $derived((view?.rows ?? []).filter(r => !technicianFilter || r.order.assignedTechnicianId === technicianFilter));
  const filteredName = $derived(view?.technicians.find(t => t.id === technicianFilter)?.displayName ?? technicianFilter);

  function technicianOptions(v: DispatchView, deviceId: string, at: string, unassigned: boolean) {
    const device = v.devices.find(d => d.id === deviceId) ?? null;
    const best = bestTechnician(v.technicians, v.visits, device, at, v.packs);
    const day = at.slice(0, 10);
    return [
      ...v.technicians.map(t => ({
        value: t.id, title: t.displayName, best: t.id === best, detail: s.stops(load(v.visits, t.id, at)),
        tags: device ? [authorized(t, device, day, v.packs) ? { text: s.authorizedFor, tone: 'success' as const } : { text: s.notAuthorized, tone: 'attention' as const }] : [],
      })),
      ...(unassigned ? [{ value: '', title: s.leaveUnassigned, detail: s.leaveUnassignedDetail }] : []),
    ];
  }

  // New work order
  let creating = $state(false);
  let busy = $state(false);
  let notice = $state('');
  let failure = $state('');
  let tried = $state(false);
  let deviceQuery = $state('');
  let form = $state<NewOrder>(blank());
  let technicianTouched = false;

  function blank(): NewOrder {
    return {
      deviceId: '', symptom: '', technicianId: '', plannedStart: choices[0]!,
      site: { addressLine: '', postalCode: '', city: '', contactName: '', contactPhone: '', accessNotes: '' },
    };
  }

  function startOrder(deviceId = '') {
    form = blank();
    form.deviceId = deviceId;
    technicianTouched = false;
    tried = false;
    failure = '';
    deviceQuery = '';
    creating = true;
  }

  // `?new` opens the form, `?device=` preselects the device (Devices → New work order).
  let openedFromAddress = false;
  $effect(() => {
    if (!view?.ready || openedFromAddress || !canCreate) return;
    if (params.has('new') || params.has('device')) {
      openedFromAddress = true;
      startOrder(view.devices.some(d => d.id === params.get('device')) ? params.get('device')! : '');
    }
  });

  // The best technician follows the device and start time until the coordinator picks one.
  $effect(() => {
    if (!view || technicianTouched || !form.deviceId) return;
    const device = view.devices.find(d => d.id === form.deviceId) ?? null;
    form.technicianId = bestTechnician(view.technicians, view.visits, device, form.plannedStart, view.packs) ?? '';
  });

  const missing = $derived(validate(form));
  const deviceMatches = $derived.by(() => {
    const q = deviceQuery.trim().toLowerCase();
    const all = view?.devices ?? [];
    const hits = q ? all.filter(d => d.serialNumber.toLowerCase().includes(q) || d.model.toLowerCase().includes(q)) : all;
    const chosen = all.find(d => d.id === form.deviceId);
    return [...(chosen ? [chosen] : []), ...hits.filter(d => d.id !== form.deviceId)].slice(0, 6);
  });

  async function submit() {
    tried = true;
    if (Object.keys(missing).length || !dispatch) {
      await tick();
      document.querySelector<HTMLElement>('dialog[open] [aria-invalid="true"], dialog[open] .invalid')?.focus();
      return;
    }
    busy = true;
    failure = '';
    try {
      await dispatch.create(form);
      creating = false;
      notice = form.technicianId ? s.planned : s.saved;
    } catch {
      failure = s.failed;
    } finally {
      busy = false;
    }
  }

  // Assign or plan the next visit of an existing order
  let planning = $state<OrderRow | null>(null);
  let planOpen = $state(false);
  let planTech = $state('');
  let planStart = $state(choices[0]!);

  function startPlan(row: OrderRow) {
    planning = row;
    planStart = choices[0]!;
    planTech = row.order.assignedTechnicianId
      ?? bestTechnician(view?.technicians ?? [], view?.visits ?? [], row.device, planStart, view?.packs ?? []) ?? '';
    failure = '';
    planOpen = true;
  }

  async function confirmPlan() {
    if (!planning || !planTech || !dispatch) return;
    busy = true;
    failure = '';
    try {
      await dispatch.plan(planning, planTech, planStart);
      planOpen = false;
      notice = s.planned;
    } catch {
      failure = s.failed;
    } finally {
      busy = false;
    }
  }

  async function cancel(row: OrderRow) {
    if (!row.last || !dispatch) return;
    busy = true;
    try {
      await dispatch.cancel(row.last);
    } catch {
      notice = s.failed;
    } finally {
      busy = false;
    }
  }

  const visitTone = (status: string) => status === 'completed' ? 'success' : status === 'on_site' ? 'attention' : 'neutral';
</script>

{#if !view?.ready}
  <Text as="p" variant="body"><span role="status">{s.loading}</span></Text>
{:else}
  <header class="top">
    <div class="title">
      <Text as="h1" variant="title">{s.title}</Text>
      <Text as="p" variant="body" tone="muted">{s.lead}</Text>
    </div>
    {#if canCreate}<Button variant="primary" icon="plus" onclick={() => startOrder()}>{s.newOrder}</Button>{/if}
  </header>

  {#if notice}<p class="notice" role="status"><Text variant="body">{notice}</Text></p>{/if}
  {#if !canAssign}<Banner kind="info" title={s.readOnly} />{/if}
  {#if technicianFilter}
    <Banner kind="info" title={s.filtered(filteredName ?? '')}>
      {#snippet action()}<Button variant="link" href="#/network/dispatch">{s.showAll}</Button>{/snippet}
    </Banner>
  {/if}

  <div class="split">
    <Card label={s.orders(rows.length)}>
      <div class="stack">
        <Text as="h2" variant="eyebrow">{s.orders(rows.length)}</Text>
        {#if !rows.length}
          <EmptyState title={s.noOrders} />
        {:else}
          <ul class="list" aria-label={s.orders(rows.length)}>
            {#each rows as row (row.order.id)}
              {@const caseId = row.last?.caseIds.at(-1)}
              <li>
                <ListRow title={row.device ? `${row.device.model} · ${row.device.serialNumber}` : row.order.deviceId}>
                  {#snippet below()}
                    <div class="detail">
                      <Text as="p" variant="body">{row.order.reportedSymptom}</Text>
                      <Text as="p" variant="caption" tone="muted">
                        <NumberSafeText text={code(row.order.id)} />{#if row.order.site}{' · '}{row.order.site.addressLine}, {row.order.site.city}{/if}
                      </Text>
                      <div class="badges">
                        <Badge tone={row.order.status === 'second_visit_needed' ? 'attention' : 'neutral'} text={label('order', row.order.status)} />
                        <Badge tone="neutral" text={row.technician?.displayName ?? s.unassigned} />
                        {#if row.last}
                          <Badge tone={visitTone(row.last.status)}
                            text={`${s.visit(row.last.sequence)} · ${label('status', row.last.status)}${row.last.outcome ? ' · ' + label('outcome', row.last.outcome) : ''} · ${when(row.last.plannedStart)}`} />
                        {:else}
                          <Badge tone="attention" text={s.noVisit} />
                        {/if}
                      </div>
                      <div class="actions">
                        {#if canAssign && canPlanVisit(row)}
                          <Button variant="secondary" disabled={busy} onclick={() => startPlan(row)}>{row.last ? s.planNext : s.assign}</Button>
                        {/if}
                        {#if canAssign && row.last?.status === 'planned'}
                          <Button variant="link" disabled={busy} onclick={() => cancel(row)}>{s.cancelVisit}</Button>
                        {/if}
                        {#if caseId}
                          <Button variant="link" href={caseLink(caseId)} onclick={event => openCase(app.openCase, event, caseId)}>{s.openCase} →</Button>
                        {/if}
                      </div>
                    </div>
                  {/snippet}
                </ListRow>
              </li>
            {/each}
          </ul>
        {/if}
      </div>
    </Card>

    <Card label={s.technicians}>
      <div class="stack">
        <Text as="h2" variant="eyebrow">{s.technicians}</Text>
        <ul class="list" aria-label={s.technicians}>
          {#each view.technicians as tech (tech.id)}
            <li><ListRow title={tech.displayName} meta={s.stops(load(view.visits, tech.id, now.toISOString()))}
              href={`#/network/dispatch?technician=${encodeURIComponent(tech.id)}`} /></li>
          {/each}
        </ul>
      </div>
    </Card>
  </div>

  <Sheet bind:open={creating} title={s.newOrder}>
    <form class="form" novalidate onsubmit={(e) => { e.preventDefault(); void submit(); }}>
      <fieldset class="group">
        <legend><Text variant="eyebrow">{s.device}</Text></legend>
        <Field search label={s.findDevice} placeholder={s.findDevice} bind:value={deviceQuery} />
        {#if deviceMatches.length}
          <OptionList label={s.chooseDevice} bind:value={form.deviceId}
            options={deviceMatches.map(d => ({ value: d.id, title: `${d.model} · ${d.serialNumber}` }))} />
        {:else}
          <Text as="p" variant="body" tone="muted">{s.noDevice}</Text>
        {/if}
        {#if tried && missing.device}<Text as="p" variant="caption" tone="stop">{s.chooseDevice}</Text>{/if}
      </fieldset>
      <fieldset class="group">
        <legend><Text variant="eyebrow">{s.customer}</Text></legend>
        <Field label={s.addressLine} bind:value={form.site.addressLine} error={tried && missing.addressLine ? s.required : undefined} />
        <div class="pair">
          <Field label={s.postalCode} bind:value={form.site.postalCode} error={tried && missing.postalCode ? s.required : undefined} />
          <Field label={s.city} bind:value={form.site.city} error={tried && missing.city ? s.required : undefined} />
        </div>
        <div class="pair">
          <Field label={s.contactName} value={form.site.contactName ?? ''} oninput={(e) => { form.site.contactName = (e.currentTarget as HTMLInputElement).value; }} />
          <Field type="tel" label={s.contactPhone} value={form.site.contactPhone ?? ''} oninput={(e) => { form.site.contactPhone = (e.currentTarget as HTMLInputElement).value; }} />
        </div>
        <Field label={s.accessNotes} value={form.site.accessNotes ?? ''} oninput={(e) => { form.site.accessNotes = (e.currentTarget as HTMLInputElement).value; }} />
      </fieldset>
      <Field multiline label={s.symptom} bind:value={form.symptom} error={tried && missing.symptom ? s.required : undefined} />
      <fieldset class="group">
        <legend><Text variant="eyebrow">{s.when}</Text></legend>
        <SegmentedControl label={s.when} options={slotOptions} bind:value={form.plannedStart} />
      </fieldset>
      <fieldset class="group">
        <legend><Text variant="eyebrow">{s.technician}</Text></legend>
        <OptionList label={s.technician} bestLabel={s.best} bind:value={form.technicianId}
          onchange={() => { technicianTouched = true; }}
          options={technicianOptions(view, form.deviceId, form.plannedStart, true)} />
      </fieldset>
      {#if failure}<Text as="p" variant="body" tone="stop"><span role="alert">{failure}</span></Text>{/if}
    </form>
    {#snippet footer()}
      <Button variant="primary" block disabled={busy} onclick={() => void submit()}>{busy ? s.saving : s.create}</Button>
    {/snippet}
  </Sheet>

  <Sheet bind:open={planOpen} title={planning ? s.planTitle(code(planning.order.id)) : s.plan}>
    {#if planning}
      <div class="form">
        <Text as="p" variant="body">{planning.device ? `${planning.device.model} · ${planning.device.serialNumber}` : ''} · {planning.order.reportedSymptom}</Text>
        <fieldset class="group">
          <legend><Text variant="eyebrow">{s.when}</Text></legend>
          <SegmentedControl label={s.when} options={slotOptions} bind:value={planStart} />
        </fieldset>
        <fieldset class="group">
          <legend><Text variant="eyebrow">{s.technician}</Text></legend>
          <OptionList label={s.technician} bestLabel={s.best} bind:value={planTech}
            options={technicianOptions(view, planning.order.deviceId, planStart, false)} />
        </fieldset>
        {#if failure}<Text as="p" variant="body" tone="stop"><span role="alert">{failure}</span></Text>{/if}
      </div>
    {/if}
    {#snippet footer()}
      <Button variant="primary" block disabled={busy || !planTech} onclick={confirmPlan}>{busy ? s.saving : s.plan}</Button>
    {/snippet}
  </Sheet>
{/if}

<style>
  .top { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: var(--rb-s-3); margin-bottom: var(--rb-s-5); }
  .title { display: grid; gap: var(--rb-s-1); min-width: 0; flex: 1 1 320px; }
  .notice { margin: 0 0 var(--rb-s-3); }
  .split { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 0.45fr); gap: var(--rb-s-5); align-items: start; margin-top: var(--rb-s-3); }
  .stack { display: grid; gap: var(--rb-s-3); }
  .list { display: grid; gap: var(--rb-s-2); margin: 0; padding: 0; list-style: none; }
  .detail { display: grid; gap: var(--rb-s-2); min-width: 0; overflow-wrap: anywhere; }
  .badges, .actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--rb-s-2); }
  .form { display: grid; gap: var(--rb-s-4); }
  .group { display: grid; gap: var(--rb-s-2); margin: 0; padding: 0; border: 0; min-width: 0; }
  .group legend { padding: 0; margin-bottom: var(--rb-s-2); }
  .pair { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: var(--rb-s-2); }
  @media (max-width: 1100px) { .split { grid-template-columns: minmax(0, 1fr); } }
</style>
