<script lang="ts">
  import {
    ActiveCaseBar, Badge, Banner, BottomBar, Button, Card, CaseCard, ChangeSummary, CheckItem, CitationCard, CompareChart, ConfidenceBar, EmptyState, OptionList, StepTimeline,
    Field, Highlight, NumberSafeText, Photo, Text, ListRow, LockedSteps, MaskOverlay, Redacted, SavedViews, SearchHeader, SegmentedControl,
    Sheet, ShortcutTiles, SideNav, StatTiles, StickyAction, TechnicianFrame, WorkspaceFrame, Table, Tabs, Timeline, VerdictCard, VisitRow,
  } from '../../../ui';
  import { aiSteps, chartDays, claims, events, nav, shortcuts, sources, steps, stats, tabs, visits } from './fixtures';

  const tabsForSteps = ['#/tech/today', '#/tech/capture', '#/tech/check', '#/tech/approve', '#/tech/decision', '#/tech/close'];
  const views = [
    { value: 'decision', label: 'Needs decision', count: 2 },
    { value: 'stop', label: 'STOP', count: 1 },
    { value: 'missing', label: 'Missing evidence', count: 1 },
    { value: 'fixed', label: 'Fixed', count: 2 },
    { value: 'all', label: 'All', count: 4 },
  ];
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
  <header><Text as="h1" variant="display">UI catalog</Text></header>
  <div class="group">
    <Text variant="body" tone="stop">E-HP</Text>
    <Text variant="body" tone="attention">ΔT 11.2 K</Text>
    <Text variant="body" tone="success">Verified</Text>
    <div><Badge tone="solid" text="Procedure FA-104 confirmed for AW9-25-1182. Rinse outdoor coil at low pressure and verify ΔT drops below 8.0 K." /></div>
  </div>
  <Text as="p" variant="body"><NumberSafeText text="Procedure FA-104 confirmed for AW9-25-1182." /></Text>
  <Text as="h2" variant="hero">Keep the customer <Highlight>on the device</Highlight>. Send the network a complete case.</Text>
  <div class="showcase">
    <TechnicianFrame embedded>
      <div class="phone-body">
        <SearchHeader searchHref="#/tech/customers" profileHref="#/tech/profile" initials="SR" />
        <div class="heading"><Text as="h2" variant="display">Today</Text><Text variant="eyebrow">4 visits · Synced</Text></div>
        <CaseCard caseId="C-2284" time="08:30" model="Tavmelby AW-9" serial="AW9-25-1182" symptom="E-HP stop after 20 min; fins blocked"
          {steps} next="Clean outdoor coil and check fan" href="#/tech/decision" />
        <Card label="Day brief">
          <div class="brief"><Text variant="caption" tone="muted">Day brief</Text><Badge origin="demo_fixture" /></div>
          <p>Gasket BRV-GSK-58 (2 in van) ready for 10:00.</p>
        </Card>
        <Card label="Visits" padding="none">
          {#each visits as visit (visit.time)}<VisitRow {...visit} />{/each}
        </Card>
        <ActiveCaseBar caseId="C-2284" model="AW-9" href="?case=C-2284#/tech/decision" />
      </div>
      {#snippet navigation()}<BottomBar label="Technician example" items={tabs} capture={{ href: '#/tech/capture', label: 'Capture' }} />{/snippet}
    </TechnicianFrame>

    <div class="decisions">
      <VerdictCard tone="success" label="Fix on site · Covered" code="FA-104" title="Clean outdoor coil and check fan" />
      <Tabs label="Case sections" tabs={['Steps', 'Manual', 'Log', 'Chat']}>
        {#snippet panel(tab)}
          {#if tab === 'Steps' || tab === 'Manual'}
            <CitationCard title="AW-9 Manual" page={14} quote="E-HP: check the outdoor heat exchanger for dirt and the fan for free rotation."
              href="/demo/heat-pump/aw9-service-manual.pdf#page=14" />
          {:else if tab === 'Log'}
            <Timeline {events} />
          {:else}
            <p>Procedure FA-104 confirmed for AW9-25-1182.</p>
          {/if}
        {/snippet}
      </Tabs>
      <div class="group">
        <Text as="h3" variant="caption" tone="muted">Safety checks</Text>
        <CheckItem label="Switch off main breaker" checked={safePower} onchange={v => safePower = v} />
        <CheckItem label="Wait 5 min for fan stop" checked={safeFan} onchange={v => safeFan = v} />
      </div>
      <LockedSteps locked={!safePower || !safeFan} progress={done ? '1 of 1' : '0 of 1'}>
        <CheckItem label="Remove side guard panel" number={1} checked={done} onchange={v => done = v} />
      </LockedSteps>
      <SegmentedControl label="Outcome" options={[{value:'fixed',label:'Fixed'}, {value:'parts',label:'Parts needed'}, {value:'escalate',label:'Escalate'}]} bind:value={outcome} />
      <VerdictCard tone="stop" label="STOP · Rule SR-04" code="0 STEPS" title="Keep pump isolated and locked out" detail="Scorched impeller points to dry running." />
    </div>
  </div>


  <section class="path" aria-label="Path components">
    <TechnicianFrame embedded>
      <div class="phone-body">
        <div class="heading"><Text as="h2" variant="display">New job</Text><Text variant="eyebrow">K1 · K2 · K4 · K9 · K10</Text></div>
        <CaseCard caseId="C-2293" time="10:15" model="Halvorn HX-1200 Mk II Variable-Speed Dual-Seal" serial="ID_REF_99887766554433221100"
          symptom="Leaking at the door seal after the spin cycle" {steps} next="Photograph the nameplate"
          actions={[{ label: 'Photograph nameplate', icon: 'camera', href: '#/tech/capture' }, { label: 'Ask service network', icon: 'messages', href: '#/tech/messages' }]}
          href="#/tech/case" />
        <ShortcutTiles label="Start work" items={shortcuts.slice(0, 4)} />
        <StatTiles label="Customer summary" items={stats} />
        <StickyAction label="Save customer" icon="check" note="Address and photos stay on this phone until you approve the export."
          onclick={() => saved++} />
      </div>
      {#snippet navigation()}<BottomBar variant="floating" label="Technician floating example" items={tabs} capture={{ href: '#/tech/capture', label: 'Capture' }} />{/snippet}
    </TechnicianFrame>

    <div class="group">
      <Text as="h2" variant="title">Path components · worst data</Text>
      <Text variant="caption" tone="muted">Saved {saved} times</Text>
      <ShortcutTiles label="Five shortcuts" items={shortcuts.slice(0, 5)} />
      <ShortcutTiles label="Six shortcuts" items={shortcuts} />
      <ShortcutTiles label="Two shortcuts" items={shortcuts.slice(4, 6)} />
      <StatTiles label="Payment" items={[{ label: 'Amount due incl. parts and call-out', value: '12,480.00 EUR', icon: 'clock', tone: 'stop', detail: 'Overdue since 14 Oct' }]} />
      <StatTiles label="Network results" items={[
        { label: 'Fixed on site', value: '1,284', icon: 'check', tone: 'success' },
        { label: 'Escalated', value: '37', icon: 'alert', tone: 'attention' },
        { label: 'Mean repair time', value: '12 min', icon: 'clock' },
        { label: 'Claims rejected', value: null, icon: 'doc' },
      ]} />
      <CaseCard caseId="C-2286" time="08:30" model="Tavmelby AW-9" serial="AW9-25-1182" {steps}
        actions={[{ label: 'Start visit', icon: 'bolt', onclick: () => saved++ }]} />
      <StickyAction label="Send claim" icon="send" disabled nav={false} note="Mask the phone number before sending."
        secondary={{ label: 'Save draft on this phone', onclick: () => saved++ }} />
    </div>
  </section>

  <section class="path" aria-label="Path components, part 2">
    <div class="group">
      <Text as="h2" variant="title">Local AI · K3 · K6</Text>
      <StepTimeline label="Local AI steps" items={aiSteps} />
      <StepTimeline label="Empty steps" items={[]} />
      <ConfidenceBar label="Recheck after masks" value={10 / 12} detail="10 of 12 masked areas found again" />
      <ConfidenceBar label="Nameplate read" value={1} />
      <ConfidenceBar label="Serial match" value={0} />
      <ConfidenceBar label="Model confidence" value={null} detail="Gemini Nano is not available on this device" />
      <Text as="h2" variant="title">What changes · K8</Text>
      <ChangeSummary before={{ label: 'Read from photo', value: 'ID_REF_99887766554433221100' }}
        after={{ label: 'Nameplate', value: 'HX850-26-0186', detail: 'Second photo · 10:42' }}
        rows={[
          { label: 'Warranty', value: 'Covered until 14 Mar 2028', tone: 'success' },
          { label: 'Phone number', value: 'Stays on this phone', tone: 'attention' },
          { label: 'Raw photo', value: 'Never leaves', tone: 'stop' },
          { label: 'Parts', value: 'Gasket BRV-GSK-58 × 2' },
        ]} />
      <ChangeSummary before={{ label: 'Now', value: '18:40' }} after={{ label: 'New', value: '18:05', detail: 'Via north depot' }} />
      <ChangeSummary title="What I save on this phone" rows={[{ label: 'Address', value: '12 Example Lane, flat 4B' }, { label: 'Leaves this phone', value: 'Nothing', tone: 'success' }]} />
    </div>
    <div class="group">
      <Text as="h2" variant="title">Options · K7</Text>
      <OptionList label="Documentation sources" options={sources} bind:value={source} />
      <Text variant="caption" tone="muted">Selected {source}</Text>
      <OptionList label="Options without best" options={sources.map((option) => ({ ...option, best: false, value: `plain-${option.value}` }))} />
      <Text as="h2" variant="title">Results · K5</Text>
      <CompareChart label="Predicted vs actual repair time" unit="min" points={chartDays} />
      <CompareChart label="Repair time, all zero" unit="min" points={chartDays.slice(0, 5).map((day) => ({ ...day, predicted: 0, actual: 0 }))} />
      <CompareChart label="Repair time, no data" points={[]} />
    </div>
  </section>

  <section class="network" aria-label="Network example">
    <WorkspaceFrame>
    {#snippet rail()}
    <SideNav brand="RedactBay Network" label="Network example" items={nav}>
      {#snippet footer()}Role: Warranty Officer{/snippet}
    </SideNav>
    {/snippet}
    <div class="work">
      <Text as="h2" variant="title">Cases &amp; claims</Text>
      <SavedViews label="Saved views" items={views} bind:value={view} />
      <Table caption="Cases &amp; claims" hideCaption compact rowKey="id" {rows} selected={record?.id}
        columns={[{key:'id',label:'Case'}, {key:'device',label:'Device & Reason'}, {key:'state',label:'State'}]}
        onselect={(row: Claim) => selected = row.id}>
        {#snippet cell(row: Claim, column)}
          {#if column.key === 'state'}<Badge tone={row.tone}>{row.state}</Badge>
          {:else if column.key === 'device'}<strong>{row.device}</strong><Text as="p" variant="caption" tone="muted">{row.reason}</Text>
          {:else}{row.id}<Text as="p" variant="caption" tone="muted">{row.serial}</Text>{/if}
        {/snippet}
      </Table>
      <Card>
        <Card tone="inset" label="Case activity" selected={record?.id === 'C-2284'}>
          <div class="group"><Text as="h2" variant="eyebrow">Case activity · C-2284</Text><Timeline {events} /></div>
        </Card>
      </Card>
    </div>
    </WorkspaceFrame>
  </section>

  <section class="controls" aria-label="Privacy and offline states">
    <div class="group">
      <Text as="h2" variant="title">What leaves this phone</Text>
      <Photo stage ratio="16/10" src="/demo/heat-pump/images/hp-01.png" alt="Tavmelby AW-9">
        <MaskOverlay label="Phone" box={{x:18,y:36,width:24,height:19}} imageWidth={100} imageHeight={100} />
        <MaskOverlay label="Face" box={{x:69,y:8,width:23,height:27}} imageWidth={100} imageHeight={100} />
      </Photo>
      <div><Redacted label="Phone" /></div>
      <Card>
        <ListRow compact title="AW-9 · AW9-25-1182">
          {#snippet trailing()}<Badge tone="success">Read</Badge>{/snippet}
        </ListRow>
        <ListRow compact title="Raw photo &amp; GPS (2.84 MB)">
          {#snippet trailing()}<Badge tone="solid">On phone</Badge>{/snippet}
        </ListRow>
      </Card>
      <Button onclick={() => sheetOpen = true}>Open sheet</Button>
      <Sheet bind:open={sheetOpen} title="What leaves this phone">
        <Badge origin="demo_fixture" />
        {#snippet footer()}<Button variant="primary" size="touch" block onclick={() => sheetOpen = false}>Approve and send</Button>{/snippet}
      </Sheet>
    </div>
    <div class="group">
      <Text as="h2" variant="title">Case states</Text>
      <CaseCard caseId="C-2291" time="10:15" model="Halvorn HX-1200 Mk II Variable-Speed Dual-Seal" serial="ID_REF_99887766554433221100" tone="stop"
        steps={steps.map((s,i) => ({...s,href:tabsForSteps[i],state:i < 4 ? 'done' : i === 4 ? 'current' : 'todo'}))}
        next="Isolate pump &amp; send claim" href="#/tech/case" />
      <Banner kind="offline" title="Offline · 2 waiting" />
      <Banner kind="attention" title="C-2290 · Missing photo" />
      <Field inline multiline label="Model" bind:value={model} />
      <Field inline mono label={serial === cardSerial ? 'Serial' : `Serial · Mismatch (${cardSerial})`} bind:value={serial}>
        {#snippet trailing()}
          {#if serial === cardSerial}
            <Badge tone="success">Match</Badge>
          {:else}
            <Button variant="link" onclick={() => serial = cardSerial}><Badge tone="attention" mono>Use {cardSerial}</Badge></Button>
          {/if}
        {/snippet}
      </Field>
      <CheckItem label="Share site address" detail={shareSite ? '12 Example Lane, Sampleton' : 'Hidden'}
        checked={shareSite} onchange={checked => shareSite = checked} />
      <EmptyState title="No visits scheduled today" />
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
