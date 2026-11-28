<!--
  @component
  Catalog of the UI layer: every component in every state, with worst-case data, plus two
  example compositions built only from src/ui. Screens copy patterns from here.
-->
<script lang="ts">
  import { Badge, Banner, BottomBar, Button, Card, EmptyState, Field, ListRow, Redacted, Sheet, SideNav, Stepper, Table, Tabs } from '../../../ui';
  import type { NavItem, StepState, TabItem } from '../../../ui';

  const longModel = 'Halvorn Industrial Pumps HX-1200 Mk II Variable-Speed Dual-Seal Edition';
  const steps = (current: number) =>
    ['Arrive', 'Capture', 'Check', 'Decision', 'Close'].map((label, i) => ({
      label,
      state: (i < current ? 'done' : i === current ? 'current' : 'todo') as StepState,
    }));

  const claims = [
    { id: 'RB-2049', device: 'Halvorn HX-850 industrial pump', serial: 'HX850-26-0186', partner: 'Rivera Field Service', evidence: '4 of 5', hoursLeft: 46, state: 'stop' },
    { id: 'RB-2047', device: longModel, serial: '', partner: 'North Ridge Service', evidence: '3 of 5', hoursLeft: 43, state: 'missing' },
    { id: 'RB-2044', device: 'Halvorn HX-1200', serial: 'HX1200-26-0624', partner: 'Rivera Field Service', evidence: '5 of 5', hoursLeft: 41, state: 'complete' },
  ];
  type Claim = (typeof claims)[number];

  const tabs: TabItem[] = [
    { href: '#/public/ui-catalog', label: 'Today', icon: 'today', current: true },
    { href: '#/public/ui-catalog', label: 'Customers', icon: 'customers' },
    { href: '#/public/ui-catalog', label: 'Messages', icon: 'messages', count: 2 },
    { href: '#/public/ui-catalog', label: 'Profile', icon: 'profile' },
  ];
  const nav: NavItem[] = [
    { href: '#/public/ui-catalog', label: 'Cases and claims', icon: 'cases', count: 11, current: true },
    { href: '#/public/ui-catalog', label: 'Devices', icon: 'device' },
    { href: '#/public/ui-catalog', label: 'Library', icon: 'book', count: 2 },
    { href: '#/public/ui-catalog', label: 'Parts', icon: 'box' },
  ];

  let sheetOpen = $state(false);
  let caseTab = $state('Documentation');
  let query = $state('');
  let serial = $state('');
  let note = $state('Suction pressure drops on restart.');
</script>

<div class="catalog">
<h1>UI catalog</h1>
<p class="lead">Every component of <code>src/ui</code> in every state, with worst-case data. The look is provisional and changes in <code>src/ui/tokens.css</code> only.</p>

<section aria-labelledby="c-buttons">
  <h2 id="c-buttons">Button</h2>
  <div class="row">
    <Button variant="primary">Approve and send</Button>
    <Button>Retake photo</Button>
    <Button variant="destructive">Decline claim</Button>
    <Button variant="link">Show original</Button>
    <Button variant="primary" disabled>Confirm 0 bar to start</Button>
    <Button icon="camera">Capture</Button>
  </div>
  <div class="phone-col">
    <Button variant="primary" size="touch" block>Start visit</Button>
    <Button size="touch" block>Fill the card by hand</Button>
  </div>
</section>

<section aria-labelledby="c-badges">
  <h2 id="c-badges">Badge</h2>
  <div class="row">
    <Badge tone="neutral">Out of warranty</Badge>
    <Badge tone="success">Complete</Badge>
    <Badge tone="attention">Serial not readable</Badge>
    <Badge tone="danger">Stop</Badge>
  </div>
  <div class="row">
    <Badge origin="on_device" detail="0.4 s · 0 bytes sent" />
    <Badge origin="in_cloud" detail="2.4 s · 86.4 KB sent" />
    <Badge origin="manual" />
    <Badge origin="demo_fixture" />
  </div>
</section>

<section aria-labelledby="c-banners">
  <h2 id="c-banners">Banner</h2>
  <div class="stack">
    <Banner kind="offline" title="Offline · 2 cases waiting to send">Last sync 07:42. Approved cases send when the phone is online.</Banner>
    <Banner kind="no-model" title="This browser can't check photos on the device">Fill the card by hand, or send the original photo to the cloud with your consent.</Banner>
    <Banner kind="attention" title="Serial not readable">Glare covers the plate. Angle the lamp away and retake.</Banner>
    <Banner kind="stop" title="Stop. Don't repair on site">Scorched impeller vanes point to dry running.</Banner>
    <Banner kind="info" title="Network asks for a photo of the kept impeller">
      RB-2049 · 10 min ago
      {#snippet action()}<Button icon="camera">Capture</Button>{/snippet}
    </Banner>
  </div>
</section>

<section aria-labelledby="c-cards">
  <h2 id="c-cards">Card, Stepper and Tabs</h2>
  <div class="grid3">
    <Card tone="dark" padding="lg" label="Current case">
      <div class="spread caption-dark"><span>NOW · 10:15</span><span>RB-2049</span></div>
      <p class="case-title">Halvorn HX-850 industrial pump</p>
      <p class="caption-dark mono">HX850-26-0186</p>
      <div class="track"><Stepper steps={steps(3)} tone="dark" stop /></div>
    </Card>
    <Card tone="stop" padding="lg" label="Stop answer">
      <p class="verb danger">Stop. Don't repair on site</p>
      <p>Scorched impeller vanes point to dry running. The warranty officer decides.</p>
    </Card>
    <Card label="Day summary">
      <p class="muted small">Your day, written on this phone</p>
      <p>4 more visits. The 12:00 pump has no readable serial number yet.</p>
      <div class="row-tight"><Badge origin="on_device" detail="0 bytes sent" /></div>
    </Card>
  </div>
  <div class="grid2">
    <Card><Stepper steps={steps(1)} /></Card>
    <Card accent="info" label="Network request"><p>Network asks for a photo of the kept impeller.</p></Card>
  </div>
  <div class="phone-col tabs-demo">
    <Tabs label="Case sections" tabs={['Documentation', 'Steps', 'Messages', 'Device']} bind:active={caseTab}>
      {#snippet panel(tab)}
        {#if tab === 'Documentation'}
          <Card label="Quote">
            <div class="spread muted small"><span>HX series warranty terms</span><span>page 3</span></div>
            <p class="quote">“Thermal overload damage to the impeller is excluded.”</p>
          </Card>
        {:else}
          <EmptyState title="{tab} for this case appear here." />
        {/if}
      {/snippet}
    </Tabs>
  </div>
</section>

<section aria-labelledby="c-list">
  <h2 id="c-list">ListRow</h2>
  <div class="phone-col">
    <Card padding="none" label="Visits">
      <ListRow title={longModel} meta="Pressure drops at full flow" href="#/public/ui-catalog">
        {#snippet leading()}<span class="time">12:00</span><img class="thumb" src="/demo/images/case-05.png" alt="" />{/snippet}
        {#snippet below()}<Badge tone="attention">Serial not readable</Badge>{/snippet}
      </ListRow>
      <ListRow title="Halvorn HX-450" meta="Suction pressure drops on restart" href="#/public/ui-catalog">
        {#snippet leading()}<span class="time">13:45</span><img class="thumb" src="/demo/images/case-08.png" alt="" />{/snippet}
      </ListRow>
      <ListRow title="Strainer gasket HX-SG-45" meta="In your van">
        {#snippet trailing()}<span class="qty">2</span>{/snippet}
      </ListRow>
    </Card>
  </div>
</section>

<section aria-labelledby="c-fields">
  <h2 id="c-fields">Field and Redacted</h2>
  <div class="grid2">
    <Field label="Serial number" bind:value={serial} mono hint="As printed on the nameplate" />
    <Field label="Serial number" value="HX850-26-0168" mono error="Doesn't match the warranty card (HX850-26-0186)" />
    <Field label="Note" bind:value={note} multiline />
    <Field label="Model" value="Halvorn HX-850" disabled hint="Read from the nameplate on this phone" />
  </div>
  <Card>
    <dl class="kv">
      <dt>Customer phone</dt><dd><Redacted label="Customer phone" width={120} /></dd>
      <dt>Handwritten note</dt><dd><Redacted label="Handwritten note with name and phone" width={160} /></dd>
      <dt>Serial</dt><dd class="mono">HX450-26-0417</dd>
    </dl>
  </Card>
</section>

<section aria-labelledby="c-empty">
  <h2 id="c-empty">EmptyState and Sheet</h2>
  <div class="grid2">
    <Card>
      <EmptyState title="No visits today. New cases from the network appear here." image="/demo/images/case-01.png" imageAlt="Halvorn HX-450 pump">
        {#snippet action()}<Button icon="plus">New case</Button>{/snippet}
      </EmptyState>
    </Card>
    <Card>
      <p>The sheet rises from the bottom on phones and slides in from the right on desktop.</p>
      <div class="row"><Button onclick={() => (sheetOpen = true)}>Open sheet</Button></div>
    </Card>
  </div>
  <Sheet bind:open={sheetOpen} title="What leaves this phone">
    <p>Card, masked photo and site address go to the network. The original photo stays here.</p>
    {#snippet footer()}<Button variant="primary" size="touch" block onclick={() => (sheetOpen = false)}>Approve and send</Button>{/snippet}
  </Sheet>
</section>

<section aria-labelledby="c-table">
  <h2 id="c-table">Table</h2>
  <Table
    caption="Needs decision"
    rowKey="id"
    selected="RB-2049"
    rows={claims}
    columns={[
      { key: 'id', label: 'Case', nowrap: true },
      { key: 'device', label: 'Device' },
      { key: 'serial', label: 'Serial', nowrap: true },
      { key: 'partner', label: 'Partner' },
      { key: 'evidence', label: 'Evidence' },
      { key: 'hoursLeft', label: 'Hours left', numeric: true },
    ]}
  >
    {#snippet cell(row: Claim, col)}
      {#if col.key === 'serial'}
        {#if row.serial}<span class="mono">{row.serial}</span>{:else}<Badge tone="attention">Missing</Badge>{/if}
      {:else if col.key === 'evidence'}
        <Badge tone={row.state === 'stop' ? 'danger' : row.state === 'missing' ? 'attention' : 'success'}>{row.evidence}</Badge>
      {:else}
        {String(row[col.key as keyof Claim])}
      {/if}
    {/snippet}
  </Table>
  <Table caption="Waiting for parts" rowKey="id" rows={[] as Claim[]} columns={[{ key: 'id', label: 'Case' }, { key: 'device', label: 'Device' }]} empty="No cases wait for parts." />
</section>

<section aria-labelledby="c-example">
  <h2 id="c-example">Example compositions</h2>
  <div class="examples">
    <div class="phone" aria-label="Example Today screen">
      <div class="phone-body">
        <Field label="Search cases, devices" type="search" search placeholder="Search cases, devices" bind:value={query} />
        <p class="muted small caps">Friday 27 November · offline, 2 waiting</p>
        <p class="title">Today</p>
        <Card tone="dark" padding="lg" label="Current case">
          <div class="spread caption-dark"><span>NOW · 10:15</span><span>RB-2049</span></div>
          <p class="case-title">Halvorn HX-850 industrial pump</p>
          <p class="caption-dark mono">HX850-26-0186</p>
          <div class="track"><Stepper steps={steps(3)} tone="dark" stop /></div>
          <a class="stop-line" href="#/public/ui-catalog"><span class="stop-word">Stop.</span> Do not repair on site</a>
        </Card>
        <Card label="Day summary">
          <p class="muted small">Your day, written on this phone</p>
          <p>4 more visits. The 12:00 pump has no readable serial number yet.</p>
        </Card>
        <Card padding="none" label="Later today">
          <ListRow title="Halvorn HX-1200 industrial pump" meta="Fixed on first visit · HX1200-26-0624" href="#/public/ui-catalog">
            {#snippet leading()}<span class="time-chip ok">08:30</span>{/snippet}
          </ListRow>
          <ListRow title={longModel} meta="Waiting to send · No serial number" href="#/public/ui-catalog">
            {#snippet leading()}<span class="time-chip warn">12:00</span>{/snippet}
          </ListRow>
        </Card>
      </div>
      <BottomBar label="Technician" items={tabs} capture={{ href: '#/public/ui-catalog', label: 'Capture' }} />
    </div>
    <div class="phone" aria-label="Example case screen">
      <div class="phone-body">
        <Card tone="dark" padding="lg" label="Case">
          <div class="spread caption-dark"><span>RB-2049 · 10:15</span><span class="mono">HX850-26-0186</span></div>
          <p class="case-title">Halvorn HX-850 industrial pump</p>
          <div class="track"><Stepper steps={steps(3)} tone="dark" stop label="Case RB-2049 progress" /></div>
        </Card>
        <Card tone="stop" padding="lg" label="Answer">
          <p class="verb danger">Stop. Do not repair on site</p>
          <p>Scorched impeller vanes point to dry running. The warranty excludes this damage and the repair needs a workshop.</p>
          <div class="row-tight"><Badge origin="in_cloud" detail="2.4 s" /></div>
        </Card>
        <Card label="Warranty quote">
          <div class="spread muted small"><span>HX series warranty terms</span><span>page 3</span></div>
          <p class="quote">“Thermal overload damage to the impeller is excluded. Scorch marks on an impeller vane are evidence of thermal overload.”</p>
        </Card>
        <Button variant="primary" size="touch" block>Send claim to network</Button>
      </div>
    </div>
    <div class="desk" aria-label="Example network screen">
      <SideNav brand="RedactBay Network" label="Service network example" items={nav}>
        {#snippet footer()}Warranty officer · Halvorn Service Network{/snippet}
      </SideNav>
      <div class="desk-body">
        <Banner kind="stop" title="RB-2049 · stop rule SR-04 burnt impeller">Claim 4 of 5: impeller not yet confirmed as kept.</Banner>
        <Stepper steps={steps(3)} stop label="Claim progress" />
        <div class="row-tight"><Badge origin="on_device" detail="triage on this workstation" /></div>
      </div>
    </div>
  </div>
</section>
</div>

<style>
  .catalog { background: var(--rb-bg); color: var(--rb-ink); font: var(--rb-t-body); margin: calc(-1 * var(--rb-s-6)) calc(-1 * var(--rb-s-4)); padding: var(--rb-s-6) var(--rb-s-4) var(--rb-s-8); }
  h1 { font: var(--rb-t-display); }
  h2 { font: var(--rb-t-title); margin-bottom: var(--rb-s-4); }
  .lead { margin-top: var(--rb-s-2); font: var(--rb-t-lead); color: var(--rb-ink-muted); max-width: 68ch; }
  section { margin-top: var(--rb-s-7); }
  .row { display: flex; flex-wrap: wrap; gap: var(--rb-s-3); align-items: center; margin-bottom: var(--rb-s-4); }
  .stack { display: grid; gap: var(--rb-s-3); max-width: 720px; }
  .phone-col { display: grid; gap: var(--rb-s-3); max-width: 390px; }
  .grid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: var(--rb-s-4); margin-top: var(--rb-s-4); }
  .grid3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: var(--rb-s-4); }
  .muted { color: var(--rb-ink-muted); }
  .caps { text-transform: uppercase; letter-spacing: 0.04em; }
  .caption-dark { font: var(--rb-t-caption); color: var(--rb-on-dark-muted); }
  .case-title { font: var(--rb-t-title); margin: var(--rb-s-2) 0 var(--rb-s-1); }
  .track { margin-top: var(--rb-s-5); }
  .stop-line { display: block; margin-top: var(--rb-s-4); padding-top: var(--rb-s-4); box-shadow: inset 0 1px 0 var(--rb-line-dark); color: var(--rb-on-dark); text-decoration: none; font: var(--rb-t-body-strong); }
  .stop-line:active { color: var(--rb-on-dark-muted); }
  .stop-line:focus-visible { outline: 2px solid var(--rb-focus); outline-offset: 2px; }
  .stop-word { color: var(--rb-stop-on-dark); }
  .quote { font: var(--rb-t-body); margin-top: var(--rb-s-2); }
  .row-tight { display: flex; flex-wrap: wrap; gap: var(--rb-s-2); margin-top: var(--rb-s-3); }
  .tabs-demo { margin-top: var(--rb-s-5); }
  .time-chip { display: grid; place-items: center; width: 48px; height: 48px; border-radius: 50%; font: var(--rb-t-caption); font-variant-numeric: tabular-nums; }
  .time-chip.ok { background: var(--rb-ok-bg); color: var(--rb-ok); }
  .time-chip.warn { background: var(--rb-warn-bg); color: var(--rb-warn); }
  .small { font: var(--rb-t-caption); }
  .verb { font: var(--rb-t-title); margin-bottom: var(--rb-s-2); }
  .verb.danger { color: var(--rb-stop); }
  .time { font: var(--rb-t-lead); font-variant-numeric: tabular-nums; width: 48px; }
  .thumb { width: 64px; height: 48px; object-fit: cover; border-radius: var(--rb-r-sm); margin-left: var(--rb-s-2); }
  .qty { font: var(--rb-t-lead); color: var(--rb-ink); }
  .mono { font-family: var(--rb-font-mono); }
  .kv { display: grid; grid-template-columns: 160px 1fr; gap: var(--rb-s-2) var(--rb-s-3); margin: 0; align-items: center; }
  .kv dt { font: var(--rb-t-caption); color: var(--rb-ink-muted); }
  .kv dd { margin: 0; }
  .examples { display: flex; flex-wrap: wrap; gap: var(--rb-s-6); align-items: flex-start; }
  .phone { width: 390px; max-width: 100%; display: grid; grid-template-rows: 1fr auto; background: var(--rb-bg); border-radius: var(--rb-r-lg); box-shadow: 0 0 0 1px var(--rb-line), var(--rb-sh-float); overflow: hidden; }
  .phone-body { display: grid; gap: var(--rb-s-4); padding: var(--rb-s-5) var(--rb-s-4); }
  .title { font: var(--rb-t-display); }
  .spread { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-3); }
  .desk { flex: 1 1 640px; min-width: 0; display: flex; border-radius: var(--rb-r-lg); overflow: hidden; box-shadow: 0 0 0 1px var(--rb-line), var(--rb-sh-float); background: var(--rb-bg); }
  .desk-body { flex: 1; min-width: 0; display: grid; gap: var(--rb-s-4); padding: var(--rb-s-5); align-content: start; }
  @media (max-width: 760px) { .desk { flex-direction: column; } .desk :global(.side) { width: 100%; } .kv { grid-template-columns: 1fr; } }
</style>
