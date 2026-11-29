<script lang="ts">
  import { strings as s } from './strings';
  import {
    ActiveCaseBar, Badge, Banner, BottomBar, Button, Card, CaseCard, ChangeSummary, CheckItem, CitationCard, CompareChart, ConfidenceBar, EmptyState, OptionList, StepTimeline,
    Field, Highlight, NumberSafeText, Photo, Text, ListRow, LockedSteps, MaskOverlay, Redacted, SavedViews, SearchHeader, SegmentedControl,
    Sheet, ShortcutTiles, SideNav, StatTiles, StickyAction, TechnicianFrame, WorkspaceFrame, Table, Tabs, Timeline, VerdictCard, VisitRow,
  } from '../../../ui';
  import { catalogFixtures } from './fixtures';

  const { aiSteps, chartDays, claims, events, nav, shortcuts, sources, steps, stats, tabs, visits } = $derived(catalogFixtures());

  const tabsForSteps = ['#/tech/today', '#/tech/capture', '#/tech/check', '#/tech/approve', '#/tech/decision', '#/tech/close'];
  const views = $derived([
    { value: 'decision', label: s.needsDecision, count: 2 },
    { value: 'stop', label: 'STOP', count: 1 },
    { value: 'missing', label: s.missingEvidence, count: 1 },
    { value: 'fixed', label: s.fixed, count: 2 },
    { value: 'all', label: s.allView, count: 4 },
  ]);
  type Claim = (typeof claims)[number];
  let view = $state('all');
  const rows = $derived(claims.filter(row =>
    view === 'all' || (view === 'decision' && row.tone !== 'success') ||
    (view === 'stop' && row.tone === 'danger') || (view === 'missing' && row.tone === 'attention') ||
    (view === 'fixed' && row.tone === 'success')));
  let selected = $state<string>('C-2291');
  const record = $derived(rows.find(row => row.id === selected) ?? rows[0]);

  let safePower = $state(false);
  let safeFan = $state(false);
  let done = $state(false);
  let outcome = $state('fixed');
  const cardSerial = 'HX850-26-0186';
  let serial = $state('HX850-26-0168');
  let model = $state('Tavmelby AW-9');
  let shareSite = $state(false);
  let sheetOpen = $state(false);
  let saved = $state(0);
  let source = $state('manual-p14');
</script>

<Card tone="page" padding="none"><div class="catalog">
  <header><Text as="h1" variant="display">{s.catalogTitle}</Text></header>
  <div class="group">
    <Text variant="body" tone="stop">E-HP</Text>
    <Text variant="body" tone="attention">ΔT 11.2 K</Text>
    <Text variant="body" tone="success">{s.verified}</Text>
    <div><Badge tone="solid" text="Procedure FA-104 confirmed for AW9-25-1182. Rinse outdoor coil at low pressure and verify ΔT drops below 8.0 K." /></div>
  </div>
  <Text as="p" variant="body"><NumberSafeText text="Procedure FA-104 confirmed for AW9-25-1182." /></Text>
  <Text as="h2" variant="hero">{s.heroLead}<Highlight>{s.heroHighlight}</Highlight>{s.heroEnd}</Text>
  <div class="showcase">
    <TechnicianFrame embedded>
      <div class="phone-body">
        <SearchHeader searchHref="#/tech/customers" profileHref="#/tech/profile" initials="SR" />
        <div class="heading"><Text as="h2" variant="display">{s.today}</Text><Text variant="eyebrow">{s.visitSummary}</Text></div>
        <CaseCard caseId="C-2284" time="08:30" model="Tavmelby AW-9" serial="AW9-25-1182" symptom="E-HP stop after 20 min; fins blocked"
          {steps} next="Clean outdoor coil and check fan" href="#/tech/decision" />
        <Card label={s.brief}>
          <div class="brief"><Text variant="caption" tone="muted">{s.brief}</Text><Badge origin="demo_fixture" /></div>
          <p>Gasket BRV-GSK-58 (2 in van) ready for 10:00.</p>
        </Card>
        <Card label={s.visitsTitle} padding="none">
          {#each visits as visit (visit.time)}<VisitRow {...visit} />{/each}
        </Card>
        <ActiveCaseBar caseId="C-2284" model="AW-9" href="?case=C-2284#/tech/decision" />
      </div>
      {#snippet navigation()}<BottomBar label={s.phoneExample} items={tabs} capture={{ href: '#/tech/capture', label: s.capture }} />{/snippet}
    </TechnicianFrame>

    <div class="decisions">
      <VerdictCard tone="success" label={s.onSiteVerdict} code="FA-104" title="Clean outdoor coil and check fan" />
      <Tabs label={s.caseSections} tabs={[s.stepsTab, s.manualTab, s.logTab, s.chatTab]}>
        {#snippet panel(tab)}
          {#if tab === s.stepsTab || tab === s.manualTab}
            <CitationCard title="AW-9 Manual" page={14} quote="E-HP: check the outdoor heat exchanger for dirt and the fan for free rotation."
              href="/demo/heat-pump/aw9-service-manual.pdf#page=14" />
          {:else if tab === s.logTab}
            <Timeline {events} />
          {:else}
            <p>Procedure FA-104 confirmed for AW9-25-1182.</p>
          {/if}
        {/snippet}
      </Tabs>
      <div class="group">
        <Text as="h3" variant="caption" tone="muted">{s.safetyTitle}</Text>
        <CheckItem label={s.powerCheck} checked={safePower} onchange={v => safePower = v} />
        <CheckItem label={s.fanCheck} checked={safeFan} onchange={v => safeFan = v} />
      </div>
      <LockedSteps locked={!safePower || !safeFan} progress={done ? s.completeProgress : s.initialProgress}>
        <CheckItem label={s.removePanel} number={1} checked={done} onchange={v => done = v} />
      </LockedSteps>
      <SegmentedControl label={s.outcome} options={[{value:'fixed',label:s.fixed}, {value:'parts',label:s.partsNeeded}, {value:'escalate',label:s.escalate}]} bind:value={outcome} />
      <VerdictCard tone="stop" label={s.ruleStop} code={s.zeroSteps} title="Keep pump isolated and locked out" detail="Scorched impeller points to dry running." />
    </div>
  </div>


  <section class="path" aria-label={s.pathSection}>
    <TechnicianFrame embedded>
      <div class="phone-body">
        <div class="heading"><Text as="h2" variant="display">{s.newJob}</Text><Text variant="eyebrow">K1 · K2 · K4 · K9 · K10</Text></div>
        <CaseCard caseId="C-2293" time="10:15" model="Halvorn HX-1200 Mk II Variable-Speed Dual-Seal" serial="ID_REF_99887766554433221100"
          symptom="Leaking at the door seal after the spin cycle" {steps} next={s.takePhoto}
          actions={[{ label: s.photoAction, icon: 'camera', href: '#/tech/capture' }, { label: s.askNetwork, icon: 'messages', href: '#/tech/messages' }]}
          href="#/tech/case" />
        <ShortcutTiles label={s.startWork} items={shortcuts.slice(0, 4)} />
        <StatTiles label={s.customerSummary} items={stats} />
        <StickyAction label={s.saveCustomer} icon="check" note={s.privacyHint}
          onclick={() => saved++} />
      </div>
      {#snippet navigation()}<BottomBar variant="floating" label={s.floatingExample} items={tabs} capture={{ href: '#/tech/capture', label: s.capture }} />{/snippet}
    </TechnicianFrame>

    <div class="group">
      <Text as="h2" variant="title">{s.pathStressTitle}</Text>
      <Text variant="caption" tone="muted">{s.saveCount(saved)}</Text>
      <ShortcutTiles label={s.fiveShortcuts} items={shortcuts.slice(0, 5)} />
      <ShortcutTiles label={s.sixShortcuts} items={shortcuts} />
      <ShortcutTiles label={s.twoShortcuts} items={shortcuts.slice(4, 6)} />
      <StatTiles label={s.payment} items={[{ label: s.amountDue, value: '12,480.00 EUR', icon: 'clock', tone: 'stop', detail: s.overdue }]} />
      <StatTiles label={s.networkResults} items={[
        { label: s.fixedOnSite, value: '1,284', icon: 'check', tone: 'success' },
        { label: s.escalated, value: '37', icon: 'alert', tone: 'attention' },
        { label: s.meanRepair, value: '12 min', icon: 'clock' },
        { label: s.claimsRejected, value: null, icon: 'doc' },
      ]} />
      <CaseCard caseId="C-2286" time="08:30" model="Tavmelby AW-9" serial="AW9-25-1182" {steps}
        actions={[{ label: s.startVisit, icon: 'bolt', onclick: () => saved++ }]} />
      <StickyAction label={s.sendClaim} icon="send" disabled nav={false} note={s.maskHint}
        secondary={{ label: s.saveDraft, onclick: () => saved++ }} />
    </div>
  </section>

  <section class="path" aria-label={s.pathSectionTwo}>
    <div class="group">
      <Text as="h2" variant="title">{s.localAiTitle}</Text>
      <StepTimeline label={s.localAiSteps} items={aiSteps} />
      <StepTimeline label={s.emptySteps} items={[]} />
      <ConfidenceBar label={s.recheck} value={10 / 12} detail={s.recheckDetail} />
      <ConfidenceBar label={s.nameplateRead} value={1} />
      <ConfidenceBar label={s.serialMatch} value={0} />
      <ConfidenceBar label={s.modelConfidence} value={null} detail={s.noLocalModel} />
      <Text as="h2" variant="title">{s.changesTitle}</Text>
      <ChangeSummary before={{ label: s.fromPhoto, value: 'ID_REF_99887766554433221100' }}
        after={{ label: s.nameplate, value: 'HX850-26-0186', detail: s.secondPhoto }}
        rows={[
          { label: s.warranty, value: s.coveredUntil, tone: 'success' },
          { label: s.phoneNumber, value: s.staysHere, tone: 'attention' },
          { label: s.rawPhoto, value: s.neverLeaves, tone: 'stop' },
          { label: s.parts, value: 'Gasket BRV-GSK-58 × 2' },
        ]} />
      <ChangeSummary before={{ label: s.now, value: '18:40' }} after={{ label: s.newValue, value: '18:05', detail: s.viaDepot }} />
      <ChangeSummary title={s.localData} rows={[{ label: s.address, value: '12 Example Lane, flat 4B' }, { label: s.leavesPhone, value: s.nothing, tone: 'success' }]} />
    </div>
    <div class="group">
      <Text as="h2" variant="title">{s.optionsTitle}</Text>
      <OptionList label={s.docSources} options={sources} bind:value={source} />
      <Text variant="caption" tone="muted">{s.selectedSource(source)}</Text>
      <OptionList label={s.unrankedOptions} options={sources.map((option) => ({ ...option, best: false, value: `plain-${option.value}` }))} />
      <Text as="h2" variant="title">{s.resultsTitle}</Text>
      <CompareChart label={s.repairChart} unit="min" points={chartDays} />
      <CompareChart label={s.zeroChart} unit="min" points={chartDays.slice(0, 5).map((day) => ({ ...day, predicted: 0, actual: 0 }))} />
      <CompareChart label={s.emptyChart} points={[]} />
    </div>
  </section>

  <section class="network" aria-label={s.networkExample}>
    <WorkspaceFrame>
    {#snippet rail()}
    <SideNav brand={s.networkBrand} label={s.networkExample} items={nav}>
      {#snippet footer()}{s.networkRole}{/snippet}
    </SideNav>
    {/snippet}
    <div class="work">
      <Text as="h2" variant="title">{s.queueTitle}</Text>
      <SavedViews label={s.savedViews} items={views} bind:value={view} />
      <Table caption={s.queueTitle} hideCaption compact rowKey="id" {rows} selected={record?.id}
        columns={[{key:'id',label:s.caseColumn}, {key:'device',label:s.deviceColumn}, {key:'state',label:s.stateColumn}]}
        onselect={(row: Claim) => selected = row.id}>
        {#snippet cell(row: Claim, column)}
          {#if column.key === 'state'}<Badge tone={row.tone}>{row.state}</Badge>
          {:else if column.key === 'device'}<strong>{row.device}</strong><Text as="p" variant="caption" tone="muted">{row.reason}</Text>
          {:else}{row.id}<Text as="p" variant="caption" tone="muted">{row.serial}</Text>{/if}
        {/snippet}
      </Table>
      <Card>
        <Card tone="inset" label={s.activity} selected={record?.id === 'C-2284'}>
          <div class="group"><Text as="h2" variant="eyebrow">{s.caseActivity('C-2284')}</Text><Timeline {events} /></div>
        </Card>
      </Card>
    </div>
    </WorkspaceFrame>
  </section>

  <section class="controls" aria-label={s.privacySection}>
    <div class="group">
      <Text as="h2" variant="title">{s.exportTitle}</Text>
      <Photo stage ratio="16/10" src="/demo/heat-pump/images/hp-01.png" alt="Tavmelby AW-9">
        <MaskOverlay label={s.phoneMask} box={{x:18,y:36,width:24,height:19}} imageWidth={100} imageHeight={100} />
        <MaskOverlay label={s.faceMask} box={{x:69,y:8,width:23,height:27}} imageWidth={100} imageHeight={100} />
      </Photo>
      <div><Redacted label={s.phoneMask} /></div>
      <Card>
        <ListRow compact title="AW-9 · AW9-25-1182">
          {#snippet trailing()}<Badge tone="success">{s.readStatus}</Badge>{/snippet}
        </ListRow>
        <ListRow compact title={s.rawSize}>
          {#snippet trailing()}<Badge tone="solid">{s.localStatus}</Badge>{/snippet}
        </ListRow>
      </Card>
      <Button onclick={() => sheetOpen = true}>{s.openSheet}</Button>
      <Sheet bind:open={sheetOpen} title={s.exportTitle}>
        <Badge origin="demo_fixture" />
        {#snippet footer()}<Button variant="primary" size="touch" block onclick={() => sheetOpen = false}>{s.approveSend}</Button>{/snippet}
      </Sheet>
    </div>
    <div class="group">
      <Text as="h2" variant="title">{s.caseStates}</Text>
      <CaseCard caseId="C-2291" time="10:15" model="Halvorn HX-1200 Mk II Variable-Speed Dual-Seal" serial="ID_REF_99887766554433221100" tone="stop"
        steps={steps.map((s,i) => ({...s,href:tabsForSteps[i],state:i < 4 ? 'done' : i === 4 ? 'current' : 'todo'}))}
        next={s.isolateAndSend} href="#/tech/case" />
      <Banner kind="offline" title={s.offline} />
      <Banner kind="attention" title={s.photoMissing('C-2290')} />
      <Field inline multiline label={s.modelLabel} bind:value={model} />
      <Field inline mono label={serial === cardSerial ? s.serialLabel : s.serialMismatch(cardSerial)} bind:value={serial}>
        {#snippet trailing()}
          {#if serial === cardSerial}
            <Badge tone="success">{s.match}</Badge>
          {:else}
            <Button variant="link" onclick={() => serial = cardSerial}><Badge tone="attention" mono>{s.useSerial(cardSerial)}</Badge></Button>
          {/if}
        {/snippet}
      </Field>
      <CheckItem label={s.shareAddress} detail={shareSite ? '12 Example Lane, Sampleton' : s.hidden}
        checked={shareSite} onchange={checked => shareSite = checked} />
      <EmptyState title={s.noVisits} />
      <div><Badge origin="manual" /></div>
    </div>
  </section>
</div></Card>

<style>
  .catalog { padding: var(--rb-s-5); }
  header { margin-bottom: var(--rb-s-5); }
  p { margin: 0; }
  .showcase, .controls, .path { display: grid; grid-template-columns: minmax(0,390px) minmax(0,1fr); gap: var(--rb-s-6); align-items: start; }
  .phone-body { display: grid; gap: var(--rb-s-3); }
  .heading, .brief { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-2); }
  .brief { margin-bottom: var(--rb-s-1); }
  .decisions, .group, .work { display: grid; gap: var(--rb-s-3); min-width: 0; align-content: start; }
  .network, .path { margin-block: var(--rb-s-6); }
  .work { padding: var(--rb-s-5); gap: var(--rb-s-5); }
  @media (max-width: 760px) {
    .catalog { padding: 0; }
    .showcase, .controls, .path { grid-template-columns: minmax(0,1fr); }
    .work { border: 1px solid var(--rb-line); padding: var(--rb-s-4); }
  }
</style>
