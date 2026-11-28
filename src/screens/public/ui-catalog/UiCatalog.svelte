<script lang="ts">
  import {
    ActiveCaseBar, Badge, Banner, BottomBar, Button, Card, CaseCard, CheckItem, CitationCard, EmptyState,
    Field, Highlight, NumberSafeText, Photo, Text, ListRow, LockedSteps, MaskOverlay, Redacted, SavedViews, SearchHeader, SegmentedControl,
    Sheet, SideNav, Table, Tabs, Timeline, VerdictCard, VisitRow,
  } from '../../../ui';
  import { claims, events, nav, steps, tabs, visits } from './fixtures';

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
  let model = $state('Aurel AW-9');
  let shareSite = $state(false);
  let sheetOpen = $state(false);
</script>

<div class="catalog">
  <h1>UI catalog</h1>
  <div class="group">
    <Text variant="body" tone="stop">E-HP</Text>
    <Text variant="body" tone="attention">ΔT 11.2 K</Text>
    <Text variant="body" tone="success">Verified</Text>
    <div><Badge tone="solid" text="Procedure FA-104 confirmed for AW9-25-1182. Rinse outdoor coil at low pressure and verify ΔT drops below 8.0 K." /></div>
  </div>
  <Text as="p" variant="body"><NumberSafeText text="Procedure FA-104 confirmed for AW9-25-1182." /></Text>
  <Text as="h2" variant="hero">Keep the customer <Highlight>on the device</Highlight>. Send the network a complete case.</Text>
  <div class="showcase">
    <div class="phone" aria-label="Technician example">
      <div class="phone-body">
        <SearchHeader searchHref="#/tech/customers" profileHref="#/tech/profile" initials="SR" />
        <div class="heading"><Text as="h2" variant="display">Today</Text><span>4 visits · Synced</span></div>
        <CaseCard caseId="C-2284" time="08:30" model="Aurel AW-9" serial="AW9-25-1182" symptom="E-HP stop after 20 min; fins blocked"
          {steps} next="Clean outdoor coil and check fan" href="#/tech/decision" />
        <Card label="Day brief">
          <div class="brief"><span>Day brief</span><Badge origin="demo_fixture" /></div>
          <p>Gasket BRV-GSK-58 (2 in van) ready for 10:00.</p>
        </Card>
        <Card label="Visits" padding="none">
          {#each visits as visit (visit.time)}<VisitRow {...visit} />{/each}
        </Card>
        <ActiveCaseBar caseId="C-2284" model="AW-9" href="?case=C-2284#/tech/decision" />
      </div>
      <BottomBar label="Technician example" items={tabs} capture={{ href: '#/tech/capture', label: 'Capture' }} />
    </div>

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
        <h3>Safety checks</h3>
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

  <section class="network" aria-label="Network example">
    <SideNav brand="RedactBay Network" label="Network example" items={nav}>
      {#snippet footer()}Role: Warranty Officer{/snippet}
    </SideNav>
    <div class="work">
      <h2>Cases &amp; claims</h2>
      <SavedViews label="Saved views" items={views} bind:value={view} />
      <Table caption="Cases &amp; claims" hideCaption compact rowKey="id" {rows} selected={record?.id}
        columns={[{key:'id',label:'Case'}, {key:'device',label:'Device & Reason'}, {key:'state',label:'State'}]}
        onselect={(row: Claim) => selected = row.id}>
        {#snippet cell(row: Claim, column)}
          {#if column.key === 'state'}<Badge tone={row.tone}>{row.state}</Badge>
          {:else if column.key === 'device'}<strong>{row.device}</strong><small>{row.reason}</small>
          {:else}{row.id}<small>{row.serial}</small>{/if}
        {/snippet}
      </Table>
      <Card>
        <Card tone="inset" label="Case activity">
          <div class="group"><Text as="h2" variant="eyebrow">Case activity · C-2284</Text><Timeline {events} /></div>
        </Card>
      </Card>
    </div>
  </section>

  <section class="controls" aria-label="Privacy and offline states">
    <div class="group">
      <h2>What leaves this phone</h2>
      <Photo stage ratio="16/10" src="/demo/heat-pump/images/hp-01.png" alt="Aurel AW-9">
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
      <h2>Case states</h2>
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
</div>

<style>
  .catalog { padding: var(--rb-s-5); background: var(--rb-bg); color: var(--rb-ink); font: var(--rb-t-body); border-radius: var(--rb-r-lg); }
  h1, h2, h3, p { margin: 0; }
  h1 { font: var(--rb-t-display); letter-spacing: -.025em; }
  h1 { margin-bottom: var(--rb-s-5); }
  h2 { font: var(--rb-t-title); }
  h3, .brief { font: var(--rb-t-caption); color: var(--rb-ink-muted); }
  .showcase, .controls { display: grid; grid-template-columns: minmax(0,390px) minmax(0,1fr); gap: var(--rb-s-6); align-items: start; }
  .phone { min-width: 0; border: 1px solid var(--rb-line); border-radius: var(--rb-r-xl); overflow: hidden; }
  .phone-body { display: grid; gap: var(--rb-s-3); padding: var(--rb-s-4); background: var(--rb-bg); }
  .heading, .brief { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-2); }
  .heading span { text-transform: uppercase; color: var(--rb-ink-muted); font: var(--rb-t-caption); letter-spacing: .04em; }
  .brief { margin-bottom: var(--rb-s-1); }
  .decisions, .group, .work { display: grid; gap: var(--rb-s-3); min-width: 0; align-content: start; }
  .network { display: grid; grid-template-columns: var(--rb-rail-width) minmax(0,1fr); border-radius: var(--rb-r-lg); overflow: hidden; background: var(--rb-frame); margin-block: var(--rb-s-6); }
  .work { background: var(--rb-bg); padding: var(--rb-s-5); margin: var(--rb-s-2) var(--rb-s-2) var(--rb-s-2) 0; border-radius: var(--rb-r-lg) 0 0 var(--rb-r-lg); gap: var(--rb-s-5); }
  small { display: block; color: var(--rb-ink-muted); font: var(--rb-t-caption); }
  @media (max-width: 760px) {
    .catalog { padding: 0; }
    .showcase, .network, .controls { grid-template-columns: minmax(0,1fr); }
    .work { margin: 0; border-radius: 0; border: 1px solid var(--rb-line); padding: var(--rb-s-4); }
    .phone { border: 0; border-radius: 0; }
    .phone-body { padding-inline: 0; }
  }
</style>
