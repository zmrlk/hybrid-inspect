<!--
  @component
  Device station on the laptop (L1–L5): read the controller export, clean it on the laptop,
  approve the card that may leave, see the catalogue decision, write to the simulator after the
  technician confirms each interlock, and compare the readings before and after.
-->
<script lang="ts">
  import { strings as s } from './strings';
  import { formatDuration } from '../../../lib/components/aiSource';
  import type { ScreenRoute } from '../../../app/router';
  import type { ServiceDecision, SharedCase } from '../../../domain';
  import { caseCode } from '../../../lib/format/caseCode';
  import { t } from '../../../lib/i18n/index.svelte';
  import {
    Badge, Banner, Button, Card, CheckItem, EmptyState, CitationCard, Redacted, SideNav, Table, Text, VerdictCard, type IconName, type NavItem,
  } from '../../../ui';
  import { useAssignedCase } from '../decision/case.svelte';
  import { refusalReasons } from '../../../rules/qualifications/eligible';
  import { watchRecord } from '../decision/record.svelte';
  import { readStoredView } from '../approve/decision';
  import { watchDecisionDay } from '../decision/day.svelte';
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
    { href: '#/tech/today', label: s.phoneNav, icon: 'camera' },
    { href: '#/network/queue', label: s.networkNav, icon: 'box' },
  ]);

  const identify = $derived(station.imported?.identify);
  const plate = $derived(record?.payload.device.serialNumber ?? null);
  const code = $derived(record ? caseCode(record as SharedCase) : '');
  let stored = $state.raw<ServiceDecision | null>(null);
  $effect(() => {
    stored = null;
    const shared = record;
    const currentOrder = order.current;
    let active = true;
    if (shared?.decision && currentOrder) void readStoredView(app.repo, shared, shared.decision, currentOrder).then(view => {
      if (active) stored = view.decision;
    }).catch(() => {});
    return () => { active = false; };
  });
  const live = $derived(station.diagnosisCaseId === record?.id ? station.diagnosis : null);
  const decision = $derived(stored && stored.kind !== 'stop' && !stored.stopRuleIds.length && live
    ? { ...live, kind: live.nextStep } : stored);
  const action = watchRecord(repo, 'fieldActions', () => decision?.fieldActionId ?? null);
  const manual = watchRecord(repo, 'docLibrary', () => action.current?.source.docId ?? station.diagnosis?.citation?.docId ?? null);
  const profile = $derived(station.profile);
  const value = (key: string) => station.imported?.readings.find(r => r.key === key)?.value;

  const order = watchRecord(repo, 'workOrders', () => record?.workOrderId ?? null);
  const day = watchDecisionDay();
  const repairAllowed = $derived(decision?.kind === 'fix_on_site' && !decision.stopRuleIds.length
    && action.current?.status === 'approved' && !!action.current.approvedBy
    && decision.steps.length === action.current.steps.length && decision.steps.every((step, i) => step === action.current?.steps[i])
    && order.current && pack.current && action.current && tech.current
    && !refusalReasons(tech.current, action.current, day.current).length);
  const dtLimit = $derived(action.current?.thresholds?.find(t => t.reading === 'sensor.evaporator_delta_k'));
  const resetLimit = $derived(profile?.settings.find(s => s.key === 'fault.reset')?.conditions.find(c => c.reading === 'sensor.hp_bar'));
  const tiles = $derived(profile ? [
    { label: s.fault, value: value('fault.active') ?? '—', caption: '> 30 bar' },
    { label: s.evaporator, value: withUnit(profile, 'sensor.evaporator_delta_k', value('sensor.evaporator_delta_k')), caption: dtLimit ? s.threshold(thresholdLabel(dtLimit)) : '' },
    { label: s.pressure, value: withUnit(profile, 'sensor.hp_bar', value('sensor.hp_bar')), caption: resetLimit ? s.resetLimit(resetLimit.value) : '' },
    { label: s.fan, value: withUnit(profile, 'sensor.fan_rpm', value('sensor.fan_rpm')), caption: '550–800 rpm' },
    { label: s.compressor, value: withUnit(profile, 'counter.compressor_hours', value('counter.compressor_hours')), caption: s.starts(withUnit(profile, 'counter.starts', value('counter.starts'))) },
    { label: s.dryRun, value: `${value('counter.dry_run_minutes') ?? '—'} min`, caption: value('counter.dry_run_minutes') === '0' ? s.normalReading : s.checkValue },
  ] : []);

  const rawLines = $derived.by(() => {
    const x = station.imported;
    if (!x) return [];
    const shown = new Set(['identify.model', 'identify.serial', 'read.state.compressor', 'read.fault.active', 'read.sensor.hp_bar',
      'read.sensor.evaporator_delta_k', 'read.sensor.fan_rpm', 'read.counter.compressor_hours']);
    const lines = x.lines.filter(l => shown.has(l.split('=')[0]));
    return [...lines, '', s.privateKeys, ...x.siteData.map(e => x.lines[e.line - 1])];
  });

  const stripped = $derived((station.imported?.siteData ?? []).map(e => {
    const [label, tone] = removalLabel((station.clean?.removals ?? []).filter(r => r.line === e.line).map(r => r.reason));
    return { line: e.line, key: `${e.section}.${e.key}`, width: Math.min(160, 8 * e.value.length), label, tone };
  }));
  const noteOrigin = $derived(station.clean?.notes.find(note => note.origin)?.origin);
  const outgoing = $derived(station.card ? JSON.stringify({
    model: station.card.model, serial: station.card.serial,
    ...Object.fromEntries(station.card.readings.map(r => [r.key, r.value])),
  }, null, 2) : '');

  const reason = $derived(profile && station.card && action.current
    ? diagnosisReason(profile, Object.fromEntries(station.card.readings.map(r => [r.key, r.value])), action.current.thresholds) : null);
  const work = $derived(station.effects.find(e => e.actionId === action.current?.id) ?? null);
  const serviced = $derived(!!work && station.serviced === work.actionId);
  const steps = $derived(action.current ? actionSteps(action.current, serviced, !!station.after) : []);
  const qualificationAction = watchRecord(repo, 'fieldActions', () => decision?.fieldActionId ?? record?.decision?.fieldActionId ?? null);
  const qualification = $derived(qualificationAction.current && tech.current
    ? qualificationBadge(qualificationAction.current.requiredQualifications, tech.current.certifications, day.current) : null);
  const glyph = { done: '✓', current: '→', todo: '○' } as const;

  const checks = $derived(profile && station.proposals[0] && station.current
    ? interlocks(station.proposals[0], profile, station.current) : []);
  let confirmed = $state<string[]>([]);
  $effect(() => { void station.proposals; confirmed = []; });
  const mayWrite = $derived(repairAllowed && checks.length > 0 && (!work || serviced) && checks.every(c => c.met && confirmed.includes(c.label)) && !station.busy);

  const rows = $derived(profile && station.before && station.after ? comparison(profile, station.before, station.after) : []);
  const result = $derived(profile && station.before && station.after ? verdict(profile, station.before, station.after) : null);

  async function primary() {
    if (step === '/tech/device' && pack.current && await sanitize(pack.current)) go('/tech/device/sanitize');
    else if (step === '/tech/device/sanitize' && record && approve()) {
      await diagnoseLive(app.repo, record, new URLSearchParams(location.search).get('demo') === 'fixture');
      go('/tech/device/diagnose');
    }
    else if (step === '/tech/device/diagnose' && repairAllowed && action.current && prepareWrite(action.current)) go('/tech/device/write');
    else if (step === '/tech/device/write' && record && app.technicianId && mayWrite) {
      const member = app.session.membership;
      const ctx = { networkId: member.networkId, actor: { uid: member.uid, roleIds: member.roleIds, technicianId: app.technicianId }, at: new Date().toISOString() };
      if (await write(app.repo, ctx, record.deviceId, app.technicianId)) go('/tech/device/verify');
    }
  }
  const head: Record<StepPath, { title: string; button: string }> = $derived({
    '/tech/device': { title: s.readTitle, button: s.sanitize },
    '/tech/device/sanitize': { title: s.sanitizeTitle, button: s.approveTelemetry },
    '/tech/device/diagnose': { title: s.diagnosisTitle, button: s.openSimulator },
    '/tech/device/write': { title: s.writeTitle, button: s.writeReset },
    '/tech/device/verify': { title: s.compareTitle, button: s.attachClose },
  });
  const blocked = $derived(station.busy || (
    step === '/tech/device' ? !pack.current || !station.imported
    : step === '/tech/device/diagnose' ? !repairAllowed
    : step === '/tech/device/write' ? !mayWrite
    : false));
</script>

{#snippet tag(tone: Tone, text: string)}
  <Badge {tone}>{text}</Badge>
{/snippet}

<div class="station">
  <SideNav brand={s.brand} label={s.stationSteps} items={nav}>
    {#snippet footer()}
      <Text as="p" variant="caption">{tech.current?.displayName ?? ''}</Text>
      <Text as="p" variant="caption" tone="muted">{s.simulatorFooter}</Text>
    {/snippet}
  </SideNav>

  <div class="work">
    <header>
      <div class="row">
        <Text as="h1" variant="title">{head[step].title}</Text>
        {#if identify}<Badge tone="neutral">{identify.model} · {identify.serial}</Badge>{/if}
        {#if step === '/tech/device'}<Badge tone="neutral">{s.readOnly}</Badge>
        {:else if step === '/tech/device/sanitize'}
          {#if noteOrigin}<Badge origin={noteOrigin} detail={s.bytesSent} />{:else}<Badge tone="neutral">{s.rulesOnly}</Badge>{/if}
        {:else if step === '/tech/device/diagnose' && decision}
          <Badge origin={decision.origin} detail={decision.origin === 'in_cloud' ? formatDuration(decision.ms) : undefined} />
        {:else if step === '/tech/device/write'}<Badge tone="neutral">{s.simulatorBadge}</Badge>
        {:else if result}<Badge tone={result.cleared ? 'success' : 'attention'}>{result.cleared ? s.verified : s.unverified}</Badge>{/if}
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

    {#if station.error}<Banner kind="stop" title={s.stationStopped}>{station.error}</Banner>{/if}

    {#if missing}
      <EmptyState title={s.readFirst}>
        {#snippet action()}<Button variant="primary" href="#/tech/device">{s.readTitle}</Button>{/snippet}
      </EmptyState>
    {:else}
    <div class="split">
      {#if step === '/tech/device'}
        <Card label={s.readings}>
          <div class="stack">
            <div class="between">
              <Text variant="eyebrow">{s.readings}</Text>
              {#if identify && plate}{@render tag(plate === identify.serial ? 'success' : 'attention', plate === identify.serial ? s.serialMatch : s.serialMismatch)}{/if}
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
        <Card label={s.rawFile}>
          <div class="stack">
            <Text variant="eyebrow">{s.rawHeading(station.imported?.source.kind === 'file' ? station.imported.source.name : DEMO_EXPORT, station.imported?.siteData.length ?? 0)}</Text>
            <Card tone="inset"><div class="pre"><Text variant="body" mono>{rawLines.join('\n')}</Text></div></Card>
          </div>
        </Card>

      {:else if step === '/tech/device/sanitize'}
        <Card label={s.localData}>
          <div class="stack">
            <Text variant="eyebrow">{s.localHeading(stripped.length)}</Text>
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
        <Card label={s.sharedData}>
          <div class="stack">
            <Text variant="eyebrow">{s.sharedHeading(station.card?.readings.length ?? 0)}</Text>
            <Card tone="inset"><div class="pre"><Text variant="body" mono>{outgoing}</Text></div></Card>
          </div>
        </Card>

      {:else if step === '/tech/device/diagnose' && decision}
        <Card label={s.diagnosis}>
          <div class="stack">
            <VerdictCard tone={repairAllowed ? 'success' : 'stop'}
              label={[KIND_LABELS[decision.kind === 'fix_on_site' && !repairAllowed ? 'escalate' : decision.kind], action.current?.displayCode, warrantyLabel(decision.warranty.status)].filter(Boolean).join(' · ')}
              title={decision.kind === 'fix_on_site' && !repairAllowed ? s.stationStopped : action.current?.title ?? decision.summary} detail={reason ?? (action.current ? decision.summary : undefined)} />
            {#if action.current}
              <CitationCard title={manual.current?.title ?? s.manual} page={action.current.source.pdfPage ?? '—'}
                quote={action.current.source.quote} href={action.current.source.pdfPage ? `${action.current.source.url}#page=${action.current.source.pdfPage}` : undefined} />
            {:else if station.diagnosis?.citation}
              {@const c = station.diagnosis.citation}
              <CitationCard title={manual.current?.title ?? s.manual} page={c.pdfPage ?? '—'} quote={c.quote} href={c.pdfPage ? `${c.url}#page=${c.pdfPage}` : undefined} />
            {/if}
            {#if decision.warranty.quote}
              <CitationCard title={s.warrantyTerms} page="{decision.warranty.pdfPage ?? '—'} · {warrantyLabel(decision.warranty.status)}" quote={decision.warranty.quote} />
            {/if}
          </div>
        </Card>
        {#if qualification && !qualification.met}{@render tag('danger', qualification.text)}{/if}
        {#if action.current && repairAllowed}
        <Card label={s.steps}>
            <Card tone="inset">
              <div class="stack">
                <div class="between">
                  <Text variant="eyebrow">{s.stepsHeading(action.current.displayCode ?? '')}</Text>
                  {#if qualification}{@render tag(qualification.met ? 'success' : 'danger', qualification.text)}{/if}
                </div>
                <ol class="steps">
                  {#each steps as item, i (i)}
                    <li class="row" aria-current={item.state === 'current' ? 'step' : undefined}>
                      <Text variant="body" tone={item.state === 'done' ? 'success' : item.state === 'current' && item.safety ? 'attention' : item.state === 'todo' ? 'muted' : 'default'}>{glyph[item.state]}</Text>
                      <Text variant="body"><strong>{i + 1}.</strong> {item.label}</Text>
                      <span class="visually-hidden">{item.state === 'done' ? s.stepDone : item.state === 'current' ? s.stepCurrent : s.stepWaiting}</span>
                    </li>
                  {/each}
                </ol>
              </div>
            </Card>
        </Card>
        {/if}

      {:else if step === '/tech/device/write' && profile && repairAllowed}
        <Card label={s.supervisedWrite}>
          <div class="stack">
            <Card tone="inset">
              <div class="stack">
                <div class="between">{@render tag('success', s.simulatorOnly)}<Text variant="caption" mono>{action.current?.displayCode ?? ''}</Text></div>
                <div class="pre"><Text variant="body" mono>{station.proposals.map(p => `write.${p.key} = ${p.value}`).join('\n')}</Text></div>
              </div>
            </Card>
            {#if work}
              <CheckItem label={work.label} checked={serviced} disabled={serviced || !app.technicianId}
                onchange={on => { if (on && app.technicianId) service(work, app.technicianId); }} />
            {/if}
            <Text variant="eyebrow">{s.safety}</Text>
            {#each checks as c (c.label)}
              <CheckItem label="{c.label} ({c.status})" checked={confirmed.includes(c.label)} disabled={!c.met}
                onchange={on => { confirmed = on ? [...confirmed, c.label] : confirmed.filter(x => x !== c.label); }} />
            {/each}
          </div>
        </Card>
        <Card label={s.readOnlyPrefixes}>
          <div class="stack">
            <Text variant="eyebrow">{s.readOnlyPrefixes}</Text>
            <Card tone="inset">
              <div class="stack">
                {#each profile.forbiddenWrites as f (f.prefix)}<Text as="p" variant="caption">{f.prefix}* · {prefixLabel(f)}</Text>{/each}
              </div>
            </Card>
          </div>
        </Card>

      {:else if step === '/tech/device/verify' && result}
        <Card label={s.comparison}>
          <div class="stack">
            <VerdictCard tone={result.cleared ? 'success' : 'attention'} label="" title={result.title} />
            <Table caption={s.comparisonCaption} hideCaption compact rowKey="key" {rows}
              columns={[{ key: 'key', label: s.keyColumn }, { key: 'before', label: s.beforeColumn, nowrap: true }, { key: 'after', label: s.afterColumn, nowrap: true }, { key: 'status', label: s.statusColumn, nowrap: true }]}>
              {#snippet cell(row, col)}
                {#if col.key === 'status'}{@render tag(row.tone, row.status)}{:else}{row[col.key]}{/if}
              {/snippet}
            </Table>
          </div>
        </Card>
        <Card label={s.receipt}>
          <div class="stack">
            <Text variant="eyebrow">{s.receipt}</Text>
            <Card tone="inset">
              <div class="stack">
                <Text as="p" variant="body" mono>{s.caseReceipt(code, action.current?.displayCode ?? '', result.cleared)}</Text>
                <Text as="p" variant="body" mono>{s.privacyReceipt}</Text>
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
