<!--
  @component
  Device station on the laptop (L1–L5): read the controller export, clean it on the laptop,
  approve the card that may leave, see the catalogue decision, write to the simulator after the
  technician confirms each interlock, and compare the readings before and after.
-->
<script lang="ts">
  import { formatDuration } from '../../../lib/components/aiSource';
  import type { ScreenRoute } from '../../../app/router';
  import type { SharedCase } from '../../../domain';
  import { caseCode } from '../../../lib/format/caseCode';
  import { t } from '../../../lib/i18n/index.svelte';
  import {
    Badge, Banner, Button, Card, CheckItem, EmptyState, CitationCard, Redacted, SideNav, Table, Text, VerdictCard, type IconName, type NavItem,
  } from '../../../ui';
  import { useAssignedCase } from '../decision/case.svelte';
  import { watchRecord } from '../decision/record.svelte';
  import { localDay } from '../profile/presentation';
  import { approve, connect, DEMO_EXPORT, diagnoseLive, prepareWrite, sanitize, service, station, write } from './session.svelte';
  import {
    actionSteps, comparison, diagnosisReason, interlocks, KIND_LABELS, prefixLabel, qualificationBadge, removalLabel, STEPS, thresholdLabel,
    verdict, warrantyLabel, withUnit, type StepPath, type Tone,
  } from './station';

  let { route }: { route: ScreenRoute } = $props();
  const step = $derived(route.path as StepPath);
  const assigned = useAssignedCase();
  const app = assigned.app;
  const record = $derived(assigned.current ?? null);
  const repo = () => app.repo;
  const device = watchRecord(repo, 'devices', () => record?.deviceId ?? null);
  const pack = watchRecord(repo, 'devicePacks', () => device.current?.packId ?? null);
  const tech = watchRecord(repo, 'technicians', () => app.technicianId);

  $effect(() => { void connect(); });

  // A step opened without the result of the one before it keeps its address and title and points back to the read.
  const ready: Record<StepPath, () => boolean> = {
    '/tech/device': () => true,
    '/tech/device/sanitize': () => !!station.card,
    '/tech/device/diagnose': () => station.approved,
    '/tech/device/write': () => station.proposals.length > 0,
    '/tech/device/verify': () => !!station.after,
  };
  const missing = $derived(!ready[step]());

  const go = (path: StepPath) => { location.hash = path; };
  const nav: NavItem[] = $derived([
    ...STEPS.map(s => ({ href: '#' + s.path, label: s.label, icon: s.icon as IconName, current: s.path === step })),
    { href: '#/tech/today', label: 'Phone 390', icon: 'camera' },
    { href: '#/network/queue', label: 'Network 1440', icon: 'box' },
  ]);

  const identify = $derived(station.imported?.identify);
  const plate = $derived(record?.payload.device.serialNumber ?? null);
  const code = $derived(record ? caseCode(record as SharedCase) : '');
  // A live cloud diagnosis of the approved card replaces the decision stored on the case, badge included.
  const decision = $derived(station.diagnosis
    ? { ...station.diagnosis, kind: station.diagnosis.nextStep }
    : record?.decision ?? null);
  const action = watchRecord(repo, 'fieldActions', () => decision?.fieldActionId ?? null);
  const manual = watchRecord(repo, 'docLibrary', () => action.current?.source.docId ?? station.diagnosis?.citation?.docId ?? null);
  const profile = $derived(station.profile);
  const value = (key: string) => station.imported?.readings.find(r => r.key === key)?.value;

  const dtLimit = $derived(action.current?.thresholds?.find(t => t.reading === 'sensor.evaporator_delta_k'));
  const resetLimit = $derived(profile?.settings.find(s => s.key === 'fault.reset')?.conditions.find(c => c.reading === 'sensor.hp_bar'));
  const tiles = $derived(profile ? [
    { label: 'Fault', value: value('fault.active') ?? '—', caption: '> 30 bar' },
    { label: 'Evaporator ΔT', value: withUnit(profile, 'sensor.evaporator_delta_k', value('sensor.evaporator_delta_k')), caption: dtLimit ? `Limit ${thresholdLabel(dtLimit)}` : '' },
    { label: 'High pressure', value: withUnit(profile, 'sensor.hp_bar', value('sensor.hp_bar')), caption: resetLimit ? `Reset < ${resetLimit.value} bar` : '' },
    { label: 'Fan speed', value: withUnit(profile, 'sensor.fan_rpm', value('sensor.fan_rpm')), caption: '550–800 rpm' },
    { label: 'Compressor', value: withUnit(profile, 'counter.compressor_hours', value('counter.compressor_hours')), caption: `${withUnit(profile, 'counter.starts', value('counter.starts'))} starts` },
    { label: 'Dry-run', value: `${value('counter.dry_run_minutes') ?? '—'} min`, caption: value('counter.dry_run_minutes') === '0' ? 'OK' : 'Check' },
  ] : []);

  const rawLines = $derived.by(() => {
    const x = station.imported;
    if (!x) return [];
    const shown = new Set(['identify.model', 'identify.serial', 'read.state.compressor', 'read.fault.active', 'read.sensor.hp_bar',
      'read.sensor.evaporator_delta_k', 'read.sensor.fan_rpm', 'read.counter.compressor_hours']);
    const lines = x.lines.filter(l => shown.has(l.split('=')[0]));
    return [...lines, '', '# Private keys (stripped on laptop):', ...x.siteData.map(e => x.lines[e.line - 1])];
  });

  const stripped = $derived((station.imported?.siteData ?? []).map(e => {
    const [label, tone] = removalLabel((station.clean?.removals ?? []).filter(r => r.line === e.line).map(r => r.reason));
    return { line: e.line, key: `${e.section}.${e.key}`, width: Math.min(160, 8 * e.value.length), label, tone };
  }));
  const onDevice = $derived(!!station.clean?.notes.some(n => n.origin === 'on_device'));
  const outgoing = $derived(station.card ? JSON.stringify({
    model: station.card.model, serial: station.card.serial,
    ...Object.fromEntries(station.card.readings.map(r => [r.key, r.value])),
  }, null, 2) : '');

  const reason = $derived(profile && station.card && action.current
    ? diagnosisReason(profile, Object.fromEntries(station.card.readings.map(r => [r.key, r.value])), action.current.thresholds) : null);
  const work = $derived(station.effects.find(e => e.actionId === action.current?.id) ?? null);
  const serviced = $derived(!!work && station.serviced === work.actionId);
  const steps = $derived(action.current ? actionSteps(action.current, serviced, !!station.after) : []);
  const qualification = $derived(action.current && tech.current
    ? qualificationBadge(action.current.requiredQualifications, tech.current.certifications, localDay(new Date())) : null);
  const glyph = { done: '✓', current: '→', todo: '○' } as const;

  const checks = $derived(profile && station.proposals[0] && station.current
    ? interlocks(station.proposals[0], profile, station.current) : []);
  let confirmed = $state<string[]>([]);
  $effect(() => { void station.proposals; confirmed = []; });
  const mayWrite = $derived(checks.length > 0 && (!work || serviced) && checks.every(c => c.met && confirmed.includes(c.label)) && !station.busy);

  const rows = $derived(profile && station.before && station.after ? comparison(profile, station.before, station.after) : []);
  const result = $derived(profile && station.before && station.after ? verdict(profile, station.before, station.after) : null);

  async function primary() {
    if (step === '/tech/device' && pack.current && await sanitize(pack.current)) go('/tech/device/sanitize');
    else if (step === '/tech/device/sanitize' && record && approve()) {
      await diagnoseLive(app.repo, record, new URLSearchParams(location.search).get('demo') === 'fixture');
      go('/tech/device/diagnose');
    }
    else if (step === '/tech/device/diagnose' && action.current && prepareWrite(action.current)) go('/tech/device/write');
    else if (step === '/tech/device/write' && record && app.technicianId && mayWrite) {
      const member = app.session.membership;
      const ctx = { networkId: member.networkId, actor: { uid: member.uid, roleIds: member.roleIds, technicianId: app.technicianId }, at: new Date().toISOString() };
      if (await write(app.repo, ctx, record.deviceId, app.technicianId)) go('/tech/device/verify');
    }
  }
  const head: Record<StepPath, { title: string; button: string }> = {
    '/tech/device': { title: 'Read & Identify', button: 'Sanitize log →' },
    '/tech/device/sanitize': { title: 'Log Sanitization', button: 'Approve telemetry →' },
    '/tech/device/diagnose': { title: 'Cloud Diagnosis', button: 'Open simulator →' },
    '/tech/device/write': { title: 'Simulator Write', button: 'Write reset →' },
    '/tech/device/verify': { title: 'Before / After', button: 'Attach & close →' },
  };
  const blocked = $derived(station.busy || (
    step === '/tech/device' ? !pack.current || !station.imported
    : step === '/tech/device/diagnose' ? decision?.kind !== 'fix_on_site' || !action.current
    : step === '/tech/device/write' ? !mayWrite
    : false));
</script>

{#snippet tag(tone: Tone, text: string)}
  <Badge {tone}>{text}</Badge>
{/snippet}

<div class="station">
  <SideNav brand="RedactBay Station" label="Device station steps" items={nav}>
    {#snippet footer()}
      <Text as="p" variant="caption">{tech.current?.displayName ?? ''}</Text>
      <Text as="p" variant="caption" tone="muted">RB-HP-1 · Simulator</Text>
    {/snippet}
  </SideNav>

  <div class="work">
    <header>
      <div class="row">
        <Text as="h1" variant="title">{head[step].title}</Text>
        {#if identify}<Badge tone="neutral">{identify.model} · {identify.serial}</Badge>{/if}
        {#if step === '/tech/device'}<Badge tone="neutral">Read-only import</Badge>
        {:else if step === '/tech/device/sanitize'}
          {#if onDevice}<Badge origin="on_device" detail="0 B sent" />{:else}<Badge tone="neutral">Rules only · 0 B sent</Badge>{/if}
        {:else if step === '/tech/device/diagnose' && decision}
          <Badge origin={decision.origin} detail={decision.origin === 'in_cloud' ? formatDuration(decision.ms) : undefined} />
        {:else if step === '/tech/device/write'}<Badge tone="neutral">Simulator · RB-HP-1</Badge>
        {:else if result}<Badge tone={result.cleared ? 'success' : 'attention'}>{result.cleared ? 'Verified' : 'Not verified'}</Badge>{/if}
      </div>
      <div class="row">
        <Text variant="caption" tone="muted">{code}</Text>
        <Button variant="link" size="touch" href="#/tech/docs" icon="doc">{t('route./tech/docs')}</Button>
        {#if step === '/tech/device/verify' && !missing}
          <Button variant="primary" href="#/tech/close">{head[step].button}</Button>
        {:else if !missing}
          <Button variant="primary" disabled={blocked} onclick={primary}>{head[step].button}</Button>
        {/if}
      </div>
    </header>

    {#if station.error}<Banner kind="stop" title="The station stopped">{station.error}</Banner>{/if}

    {#if missing}
      <EmptyState title="Read the controller first.">
        {#snippet action()}<Button variant="primary" href="#/tech/device">Read & Identify</Button>{/snippet}
      </EmptyState>
    {:else}
    <div class="split">
      {#if step === '/tech/device'}
        <Card label="Controller readings">
          <div class="stack">
            <div class="between">
              <Text variant="eyebrow">Controller readings</Text>
              {#if identify && plate}{@render tag(plate === identify.serial ? 'success' : 'attention', plate === identify.serial ? 'S/N match' : 'S/N mismatch')}{/if}
            </div>
            <div class="tiles">
              {#each tiles as t (t.label)}
                <Card tone="inset">
                  <Text as="p" variant="caption" tone="muted">{t.label}</Text>
                  <Text as="p" variant="title">{t.value}</Text>
                  <Text as="p" variant="caption" tone="muted">{t.caption}</Text>
                </Card>
              {/each}
            </div>
          </div>
        </Card>
        <Card label="Raw file">
          <div class="stack">
            <Text variant="eyebrow">Raw file · {station.imported?.source.kind === 'file' ? station.imported.source.name : DEMO_EXPORT} ({station.imported?.siteData.length ?? 0} private keys)</Text>
            <Card tone="inset"><div class="pre"><Text variant="body" mono>{rawLines.join('\n')}</Text></div></Card>
          </div>
        </Card>

      {:else if step === '/tech/device/sanitize'}
        <Card label="Stays on laptop">
          <div class="stack">
            <Text variant="eyebrow">Stays on laptop ({stripped.length} keys stripped)</Text>
            <Card tone="inset">
              <div class="stack">
                {#each stripped as s (s.line)}
                  <div class="between">
                    <span class="row"><Text variant="caption" mono>{s.key} =</Text><Redacted label={s.key} width={s.width} /></span>
                    {@render tag(s.tone, s.label)}
                  </div>
                {/each}
              </div>
            </Card>
          </div>
        </Card>
        <Card label="Leaves to network">
          <div class="stack">
            <Text variant="eyebrow">Leaves to network ({station.card?.readings.length ?? 0} readings)</Text>
            <Card tone="inset"><div class="pre"><Text variant="body" mono>{outgoing}</Text></div></Card>
          </div>
        </Card>

      {:else if step === '/tech/device/diagnose' && decision}
        <Card label="Diagnosis">
          <div class="stack">
            <VerdictCard tone={decision.kind === 'fix_on_site' ? 'success' : 'stop'}
              label={[KIND_LABELS[decision.kind], action.current?.displayCode, warrantyLabel(decision.warranty.status)].filter(Boolean).join(' · ')}
              title={action.current?.title ?? decision.summary} detail={reason ?? (action.current ? decision.summary : undefined)} />
            {#if action.current}
              <CitationCard title={manual.current?.title ?? 'Manual'} page={action.current.source.pdfPage ?? '—'}
                quote={action.current.source.quote} href={action.current.source.pdfPage ? `${action.current.source.url}#page=${action.current.source.pdfPage}` : undefined} />
            {:else if station.diagnosis?.citation}
              {@const c = station.diagnosis.citation}
              <CitationCard title={manual.current?.title ?? 'Manual'} page={c.pdfPage ?? '—'} quote={c.quote} href={c.pdfPage ? `${c.url}#page=${c.pdfPage}` : undefined} />
            {/if}
            {#if decision.warranty.quote}
              <CitationCard title="Warranty terms" page="{decision.warranty.pdfPage ?? '—'} · {warrantyLabel(decision.warranty.status)}" quote={decision.warranty.quote} />
            {/if}
          </div>
        </Card>
        {#if action.current}
        <Card label="Steps">
            <Card tone="inset">
              <div class="stack">
                <div class="between">
                  <Text variant="eyebrow">Steps · {action.current.displayCode}</Text>
                  {#if qualification}{@render tag(qualification.met ? 'success' : 'danger', qualification.text)}{/if}
                </div>
                <ol class="steps">
                  {#each steps as s, i (i)}
                    <li class="row" aria-current={s.state === 'current' ? 'step' : undefined}>
                      <Text variant="body" tone={s.state === 'done' ? 'success' : s.state === 'current' && s.safety ? 'attention' : s.state === 'todo' ? 'muted' : 'default'}>{glyph[s.state]}</Text>
                      <Text variant="body"><strong>{i + 1}.</strong> {s.label}</Text>
                      <span class="visually-hidden">{s.state === 'done' ? 'done' : s.state === 'current' ? 'current step' : 'waiting'}</span>
                    </li>
                  {/each}
                </ol>
              </div>
            </Card>
        </Card>
        {/if}

      {:else if step === '/tech/device/write' && profile}
        <Card label="Supervised write">
          <div class="stack">
            <Card tone="inset">
              <div class="stack">
                <div class="between">{@render tag('success', 'SIMULATOR ONLY')}<Text variant="caption" mono>{action.current?.displayCode ?? ''}</Text></div>
                <div class="pre"><Text variant="body" mono>{station.proposals.map(p => `write.${p.key} = ${p.value}`).join('\n')}</Text></div>
              </div>
            </Card>
            {#if work}
              <CheckItem label={work.label} checked={serviced} disabled={serviced || !app.technicianId}
                onchange={on => { if (on && app.technicianId) service(work, app.technicianId); }} />
            {/if}
            <Text variant="eyebrow">Safety interlocks</Text>
            {#each checks as c (c.label)}
              <CheckItem label="{c.label} ({c.status})" checked={confirmed.includes(c.label)} disabled={!c.met}
                onchange={on => { confirmed = on ? [...confirmed, c.label] : confirmed.filter(x => x !== c.label); }} />
            {/each}
          </div>
        </Card>
        <Card label="Read-only key prefixes">
          <div class="stack">
            <Text variant="eyebrow">Read-only key prefixes</Text>
            <Card tone="inset">
              <div class="stack">
                {#each profile.forbiddenWrites as f (f.prefix)}<Text as="p" variant="caption">{f.prefix}* · {prefixLabel(f)}</Text>{/each}
              </div>
            </Card>
          </div>
        </Card>

      {:else if step === '/tech/device/verify' && result}
        <Card label="Before and after">
          <div class="stack">
            <VerdictCard tone={result.cleared ? 'success' : 'attention'} label="" title={result.title} />
            <Table caption="Readings before and after the write" hideCaption compact rowKey="key" {rows}
              columns={[{ key: 'key', label: 'Key' }, { key: 'before', label: 'Before', nowrap: true }, { key: 'after', label: 'After', nowrap: true }, { key: 'status', label: 'Status', nowrap: true }]}>
              {#snippet cell(row, col)}
                {#if col.key === 'status'}{@render tag(row.tone, row.status)}{:else}{row[col.key]}{/if}
              {/snippet}
            </Table>
          </div>
        </Card>
        <Card label="Case receipt">
          <div class="stack">
            <Text variant="eyebrow">Case receipt</Text>
            <Card tone="inset">
              <div class="stack">
                <Text as="p" variant="body" mono>Case {code} · {action.current?.displayCode ?? ''} {result.cleared ? 'verified' : 'not verified'}</Text>
                <Text as="p" variant="body" mono>Personal data attached: 0 B</Text>
              </div>
            </Card>
          </div>
        </Card>
      {/if}
    </div>
    {/if}
  </div>
</div>

<style>
  .station { display: grid; grid-template-columns: auto minmax(0, 1fr); min-height: 100dvh; }
  .work { display: grid; align-content: start; gap: var(--rb-s-5); min-width: 0; padding: var(--rb-s-5); }
  header, .row, .between { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-3); flex-wrap: wrap; }
  .row { justify-content: flex-start; }
  .split { display: grid; grid-template-columns: minmax(0, 4fr) minmax(0, 3fr); gap: var(--rb-s-5); align-items: start; }
  .stack { display: grid; gap: var(--rb-s-3); }
  .tiles { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--rb-s-3); }
  .pre { white-space: pre-wrap; }
  .steps { display: grid; gap: var(--rb-s-3); margin: 0; padding: 0; list-style: none; }
  .steps .row { flex-wrap: nowrap; align-items: baseline; gap: var(--rb-s-2); }
  .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  @media (max-width: 1024px) {
    .split { grid-template-columns: minmax(0, 1fr); }
  }
  @media (max-width: 760px) {
    .station { grid-template-columns: minmax(0, 1fr); }
    .work { padding: var(--rb-s-4) 0; }
    /* A key=value line is one word; scroll it rather than split a number. */
    .pre { white-space: pre; overflow-x: auto; }
  }
</style>
