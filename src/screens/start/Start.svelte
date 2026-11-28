<script lang="ts">
  import { useApp } from '../../app/context.svelte';
  import { PROTOTYPE_CASE_CODES } from '../../data/memory/seed/prototype';
  import type { LocalModelStatus } from '../../lib/contracts';
  import { localStatus } from '../../lib/ai/local';
  import type { SharedCase } from '../../domain';
  import { Badge, Button, Card, Icon, ListRow } from '../../ui';

  const app = useApp();
  const DEMO_CASES: readonly string[] = Object.values(PROTOTYPE_CASE_CODES);

  let model = $state<LocalModelStatus | null>(null);
  $effect(() => { void localStatus().then((status) => { model = status; }); });

  let cases = $state.raw<SharedCase[] | null>(null);
  $effect(() => {
    const technicianId = app.technicianId;
    if (!technicianId) { cases = []; return; }
    return app.repo.subscribe('cases', { technicianId }, (records) => {
      cases = DEMO_CASES.flatMap((id) => records.filter((c) => c.id === id));
    });
  });

  // Each entry opens in the first role of that side the member holds; without one the link only navigates.
  function enter(side: 'technician' | 'network') {
    const role = app.session.roles.find((r) => r.side === side);
    if (role) app.session.setRole(role.id);
  }

  function caseHref(id: string) {
    const url = new URL(location.href);
    url.searchParams.set('case', id);
    url.hash = '/tech/decision';
    return url.href;
  }

  function openCase(event: MouseEvent, id: string) {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    enter('technician');
    app.openCase(id);
    location.hash = '/tech/decision';
  }
</script>

<div class="start">
  <header class="top">
    <strong>RedactBay</strong>
    {#if model}
      <Badge tone={model === 'available' ? 'success' : 'neutral'}>
        <Icon name="chip" size={16} />{model === 'available' ? 'On device AI ready' : 'Manual mode'}
      </Badge>
    {/if}
  </header>

  <div class="intro">
    <h1>Keep the customer on the device. Send the network a complete case.</h1>
    <p>On-device AI masks personal data on photos, voice notes, and USB logs before cloud Gemini cites the manual page or files a 5/5 warranty claim.</p>
    <div class="entries">
      <Button variant="primary" size="touch" href="#/tech/today" onclick={() => enter('technician')}>Technician · Phone 390</Button>
      <Button size="touch" href="#/network/queue" onclick={() => enter('network')}>Service Network · 1440</Button>
    </div>
  </div>

  {#if cases?.length}
    <Card padding="none" label="Demo cases">
      {#each cases as c (c.id)}
        <ListRow title="{c.id} · {c.payload.card.equipment}" meta={c.payload.card.symptom ?? undefined}
          href={caseHref(c.id)} onclick={(event) => openCase(event, c.id)}>
          {#snippet trailing()}
            {#if c.decision?.kind === 'stop'}<Badge tone="danger">STOP</Badge>
            {:else if c.decision?.kind === 'fix_on_site'}<Badge tone="success">Fix on site</Badge>{/if}
          {/snippet}
        </ListRow>
      {/each}
    </Card>
  {/if}

  <div class="steps">
    <Card tone="dark">
      <span class="label">1 · On device (0 B)</span>
      <strong>Mask PII locally</strong>
      <p>Reads serials, masks faces and phone notes, strips Wi-Fi keys from logs.</p>
    </Card>
    <Card>
      <span class="label">2 · What leaves</span>
      <strong>Approve export</strong>
      <p>Clear receipt of what stays on the device vs. the masked JPEG and 6-field card.</p>
    </Card>
    <Card>
      <span class="label">3 · Cloud decision</span>
      <strong>Cited fix or STOP</strong>
      <p>Cites the exact PDF manual page for repair or sends a 5/5 warranty claim.</p>
    </Card>
  </div>
</div>

<style>
  .start { display: grid; gap: var(--rb-s-5); }
  .top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--rb-s-3); }
  .intro { display: grid; gap: var(--rb-s-4); max-width: 820px; }
  h1 { font: var(--rb-t-hero); letter-spacing: -0.025em; }
  .entries { display: flex; flex-wrap: wrap; gap: var(--rb-s-3); }
  .steps { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--rb-s-4); }
  .steps :global(section) { display: grid; align-content: start; gap: var(--rb-s-2); }
  @media (max-width: 760px) {
    h1 { font: var(--rb-t-display); }
    .entries { display: grid; }
    .steps { grid-template-columns: 1fr; }
  }
</style>
