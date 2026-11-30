<script lang="ts">
  import { t } from '../../lib/i18n/index.svelte';
  import { demoFailure, strings as s } from './strings';
  import { isJury, juryScenarioId } from './jury';
  import { useApp } from '../../app/context.svelte';
  import { PROTOTYPE_CASE_CODES } from '../../data/memory/seed/prototype';
  import type { LocalModelStatus } from '../../lib/contracts';
  import { localStatus } from '../../lib/ai/local';
  import type { SharedCase } from '../../domain';
  import type { DemoClient } from '../../data/demo-session/join';
  import { Badge, Banner, Button, Card, Field, Highlight, Icon, ListRow, Text } from '../../ui';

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

  const shared = $derived(app.session.demoId !== 'local');
  const owner = $derived(shared && app.session.uid === app.session.ownerUid);
  let busy = $state(false);
  let failure = $state<string | null>(null);
  let pairCode = $state<string | null>(null);
  let joinCode = $state('');

  /** The sandbox is chosen at page load (`?sandbox=`), so switching to another one reloads into it. */
  function openSandbox(demoId: string, path: string) {
    const url = new URL(location.href);
    url.search = '';
    url.searchParams.set('sandbox', demoId);
    url.hash = path;
    location.assign(url.href);
  }

  async function run(action: (client: DemoClient) => Promise<void>) {
    busy = true;
    failure = null;
    try {
      const { signInDemoClient } = await import('../../data/demo-session/join');
      await action(await signInDemoClient());
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
    } finally {
      busy = false;
    }
  }

  const jury = isJury();

  // The juror starts where a technician starts at a new customer: Add customer, then Add device.
  const startJury = () => run(async (client) => {
    const { seedDemoSession, resetDemoSession } = await import('../../data/demo-session/seed');
    const sandbox = owner ? await resetDemoSession(client, app.session.demoId) : await seedDemoSession(client);
    const url = new URL(location.href);
    url.search = new URLSearchParams({ sandbox, jury: juryScenarioId, demo: 'fixture' }).toString();
    url.hash = '/tech/customers';
    location.assign(url.href);
  });

  const startShared = () => run(async (client) => {
    const { seedDemoSession } = await import('../../data/demo-session/seed');
    openSandbox(await seedDemoSession(client), '/network/queue');
  });

  const pair = () => run(async (client) => {
    const { issueJoinCode } = await import('../../data/demo-session/join');
    pairCode = await issueJoinCode(client, app.session.demoId);
  });

  const reset = () => run(async (client) => {
    const { resetDemoSession } = await import('../../data/demo-session/seed');
    openSandbox(await resetDemoSession(client, app.session.demoId), '/network/queue');
  });

  const join = (event: SubmitEvent) => {
    event.preventDefault();
    return run(async (client) => {
      const { joinDemoSession } = await import('../../data/demo-session/join');
      const demoId = joinCode.trim().toUpperCase().split('-')[0];
      try {
        await joinDemoSession(client, joinCode);
      } catch (error) {
        // A device that joined before keeps its membership; it only needs to open the sandbox again.
        if (!(error instanceof Error && error.message.startsWith('This device is already a member'))) throw error;
      }
      openSandbox(demoId, '/tech/today');
    });
  };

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
    <Text as="h1" variant="body"><strong>RedactBay</strong></Text>
    {#if model}
      <Badge tone={model === 'available' ? 'success' : 'neutral'}>
        <Icon name="chip" size={16} />{model === 'available' ? s.aiReady : s.manualMode}
      </Badge>
    {/if}
  </header>

  <div class="intro">
    <Text as="h2" variant="hero">{s.heroLead}<Highlight>{s.heroHighlight}</Highlight>{s.heroEnd}</Text>
    <Text as="p" variant="body" tone="muted">{s.intro}</Text>
    <div class="entries">
      {#if !shared}
        <Button variant="primary" size="touch" disabled={busy} onclick={startJury}>{s.tryDemo}</Button>
        <Button size="touch" disabled={busy} onclick={startShared}>{s.launchDemo}</Button>
      {:else if owner}
        <Button variant="primary" size="touch" disabled={busy} onclick={pair}>{s.pairDevice}</Button>
      {/if}
      <Button size="touch" href="#/tech/today" onclick={() => enter('technician')}>{s.technicianEntry}</Button>
      <Button size="touch" href="#/network/queue" onclick={() => enter('network')}>{s.networkEntry}</Button>
      <Button variant="link" size="touch" href="#/how">{t('route./how')}</Button>
    </div>
    {#if pairCode}<Text as="p" variant="title" mono>{pairCode}</Text>{/if}
    {#if !shared}
      <form class="join" onsubmit={join}>
        <Field label={s.joinCode} bind:value={joinCode} mono inline disabled={busy} />
        <Button type="submit" size="touch" disabled={busy || !joinCode.trim()}>{s.joinSession}</Button>
      </form>
    {:else if owner}
      <div><Button variant="link" disabled={busy} onclick={jury ? startJury : reset}>{s.resetDemo}</Button></div>
    {/if}
    {#if failure}<Banner kind="attention" title={s.sharedFailure}>{demoFailure(failure)}</Banner>{/if}
  </div>

  {#if cases?.length}
    <Card padding="none" label={s.demoCases}>
      {#each cases as c (c.id)}
        <ListRow title="{c.id} · {c.payload.card.equipment}" meta={c.payload.card.symptom ?? undefined}
          href={caseHref(c.id)} onclick={(event) => openCase(event, c.id)}>
          {#snippet trailing()}
            {#if c.decision?.kind === 'stop'}<Badge tone="danger">STOP</Badge>
            {:else if c.decision?.kind === 'fix_on_site'}<Badge tone="success">{s.onSite}</Badge>{/if}
          {/snippet}
        </ListRow>
      {/each}
    </Card>
  {/if}

  <div class="steps">
    <Card tone="dark">
      <Text variant="caption">{s.localStep}</Text>
      <strong>{s.maskTitle}</strong>
      <p>{s.maskHint}</p>
    </Card>
    <Card>
      <Text variant="eyebrow">{s.exportStep}</Text>
      <strong>{s.approveExport}</strong>
      <p>{s.exportHint}</p>
    </Card>
    <Card>
      <Text variant="eyebrow">{s.cloudStep}</Text>
      <strong>{s.decisionTitle}</strong>
      <p>{s.decisionHint}</p>
    </Card>
  </div>
</div>

<style>
  .start { display: grid; gap: var(--rb-s-5); }
  .top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--rb-s-3); }
  .intro { display: grid; gap: var(--rb-s-4); max-width: 820px; }
  .entries { display: flex; flex-wrap: wrap; gap: var(--rb-s-3); }
  .join { display: flex; flex-wrap: wrap; align-items: end; gap: var(--rb-s-3); }
  .steps { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--rb-s-4); }
  .steps :global(section) { display: grid; align-content: start; gap: var(--rb-s-2); }
  @media (max-width: 760px) {
    .entries { display: grid; }
    .steps { grid-template-columns: 1fr; }
  }
</style>
