<script lang="ts">
  import { onMount } from 'svelte';
  import { useApp } from '../../../app/context.svelte';
  import type { Company, PartStock, RoleId, Technician } from '../../../domain';
  import { localStatus } from '../../../lib/ai/local';
  import type { LocalModelStatus } from '../../../lib/contracts';
  import { caseCode } from '../../../lib/format/caseCode';
  import { ActiveCaseBar, Badge, Banner, Button, Card, EmptyState, SegmentedControl, Sheet } from '../../../ui';
  import { caseHref, visitView } from '../today/presentation';
  import { readSchedule } from '../today/schedule';
  import { authorizationLabel, certificateLabel, initials, localDay, modelState, validity } from './presentation';

  const app = useApp();
  let technician = $state.raw<Technician | null>(null);
  let company = $state.raw<Company | null>(null);
  let stock = $state.raw<PartStock[] | null>(null);
  let active = $state.raw<{ caseId: string; model: string; href: string } | null>(null);
  let failed = $state(false);
  let attempt = $state(0);
  let model = $state<LocalModelStatus | null>(null);
  let pairing = $state<{ code: string | null; error: string | null; busy: boolean }>({ code: null, error: null, busy: false });
  let pairOpen = $state(false);

  const today = localDay(new Date());
  const roles = $derived(app.session.roles.filter((r) => r.side === 'technician'));
  const credentials = $derived(technician ? [
    ...technician.certifications.map((c) => ({ key: c.kind + c.number, title: certificateLabel(c), number: c.number, ...validity(c.validUntil, today) })),
    ...technician.authorizations.map((a) => ({ key: a.manufacturer + a.family, title: authorizationLabel(a), number: null, ...validity(a.validUntil, today) })),
  ] : []);
  const device = $derived(modelState(model));
  const canManage = $derived(app.session.can('company.manage'));

  $effect(() => {
    const { repo, technicianId } = app;
    void attempt;
    let live = true;
    failed = false;
    technician = company = null;
    if (!technicianId) return;
    const stopTechnician = repo.subscribeDoc('technicians', technicianId, (tech) => {
      if (!live) return;
      technician = tech;
      failed = !tech;
      if (tech) repo.get('companies', tech.companyId).then((firm) => { if (live) company = firm; }, () => undefined);
    });
    readSchedule(repo, technicianId, new Date()).then((rows) => {
      const row = rows.find((r) => r.visit.status === 'on_site');
      if (live) active = row ? { caseId: caseCode({ id: visitView(row).caseId }), model: row.model ?? 'Device', href: visitView(row).resume } : null;
    }, () => { if (live) active = null; });
    const stop = repo.subscribe('partStock', { ownerId: technicianId, location: 'van' }, (rows) => {
      if (live) stock = [...rows].sort((a, b) => a.name.localeCompare(b.name));
    });
    return () => { live = false; stop(); stopTechnician(); };
  });

  onMount(() => {
    let live = true;
    const read = () => localStatus().then((s) => { if (live) model = s; });
    void read();
    // The status changes while Chrome downloads Gemini Nano; nothing notifies the page.
    const timer = setInterval(() => { if (model === 'downloading' || model === null) void read(); }, 5000);
    return () => { live = false; clearInterval(timer); };
  });

  function chooseRole(id: RoleId) {
    app.session.setRole(id);
  }

  async function pair() {
    pairOpen = true;
    if (pairing.busy) return;
    pairing = { code: null, error: null, busy: true };
    const demoId = app.session.demoId;
    if (demoId === 'local') {
      pairing = { code: null, error: 'Pairing works in the online demo', busy: false };
      return;
    }
    try {
      const { issueJoinCode, signInDemoClient } = await import('../../../data/demo-session/join');
      pairing = { code: await issueJoinCode(await signInDemoClient(), demoId), error: null, busy: false };
    } catch {
      pairing = { code: null, error: 'Couldn’t create a join code', busy: false };
    }
  }
</script>

<div class="profile">
  {#if active}
    <ActiveCaseBar caseId={active.caseId} model={active.model} href={active.href} />
  {/if}

  {#if !app.technicianId}
    <EmptyState title="No technician assigned" />
  {:else if failed}
    <Banner kind="attention" title="Couldn’t load your profile">
      {#snippet action()}<Button variant="link" size="touch" onclick={() => attempt++}>Retry</Button>{/snippet}
    </Banner>
  {:else if !technician}
    <p role="status">Loading profile…</p>
  {:else}
    <header class="who">
      <div>
        {#if company}<p class="eyebrow">{company.name}</p>{/if}
        <h1>{technician.displayName}</h1>
      </div>
      <span class="avatar" aria-hidden="true">{initials(technician.displayName)}</span>
    </header>

    {#if roles.length > 1}
      <SegmentedControl label="Role" options={roles.map((r) => ({ value: r.id, label: r.label }))}
        value={app.session.role.id} onchange={chooseRole} />
    {/if}

    <Card label="Certificates">
      <p class="eyebrow">Certificates</p>
      <ul>
        {#each credentials as c (c.key)}
          <li data-expired={c.expired || undefined}>
            <span class="name"><b>{c.title}</b>{#if c.number} · <span class="mono">{c.number}</span>{/if}</span>
            <Badge tone={c.tone}>{c.text}</Badge>
          </li>
        {:else}
          <li>No certificates on file</li>
        {/each}
      </ul>
    </Card>

    <Card label="Van stock">
      <p class="eyebrow">Van stock</p>
      {#if stock === null}
        <p role="status">Loading stock…</p>
      {:else if !stock.length}
        <p class="empty">Van is empty</p>
      {:else}
        <ul>
          {#each stock as s (s.id)}
            <li>
              <span class="name">{s.name} (<span class="mono">{s.partNumber}</span>)</span>
              {#if s.qty === 0}<Badge tone="attention">0</Badge>{:else}<b class="num">{s.qty}</b>{/if}
            </li>
          {/each}
        </ul>
      {/if}
    </Card>

    <Card label="This device">
      <ul>
        <li><span class="name">Gemini Nano</span><Badge tone={device.tone}>{device.text}</Badge></li>
        <li><span class="name">Offline drafts</span><b class="num">{app.pendingCaseCount ?? 'Unavailable'}</b></li>
      </ul>
    </Card>

    {#if canManage}
      <Button variant="primary" size="touch" block onclick={pair}>Pair laptop</Button>
    {/if}
  {/if}
</div>

<Sheet bind:open={pairOpen} title="Pair laptop">
  {#if pairing.busy}
    <p role="status">Creating join code…</p>
  {:else if pairing.error}
    <Banner kind="attention" title={pairing.error}>
      {#snippet action()}<Button variant="link" size="touch" onclick={pair}>Retry</Button>{/snippet}
    </Banner>
  {:else if pairing.code}
    <p class="code mono" aria-label="Join code">{pairing.code}</p>
  {/if}
</Sheet>

<style>
  .profile { display: grid; align-content: start; min-width: 0; gap: var(--rb-s-3); max-width: 64ch; margin-inline: auto; }
  .who { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-3); }
  .who > div { min-width: 0; }
  h1 { font: var(--rb-t-display); overflow-wrap: anywhere; }
  .eyebrow { margin: 0 0 var(--rb-s-2); font: var(--rb-t-caption); color: var(--rb-ink-muted); text-transform: uppercase; }
  .who .eyebrow { margin: 0; }
  .avatar {
    flex: none; display: grid; place-items: center; width: var(--rb-hit); height: var(--rb-hit);
    border-radius: var(--rb-r-pill); background: var(--rb-surface-strong); font: var(--rb-t-caption);
  }
  ul { display: grid; gap: var(--rb-s-2); margin: 0; padding: 0; list-style: none; }
  li { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-3); }
  .name { min-width: 0; overflow-wrap: anywhere; }
  .mono { font-family: var(--rb-font-mono); white-space: nowrap; }
  .num { flex: none; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .empty { margin: 0; color: var(--rb-ink-muted); }
  .code { margin: 0; white-space: nowrap; user-select: all; }
  @media (prefers-reduced-motion: reduce) { .profile * { transition: none; } }
</style>
