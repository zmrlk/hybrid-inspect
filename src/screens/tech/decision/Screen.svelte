<script lang="ts">
  import './decision.css';
  import { onMount } from 'svelte';
  import { Banner, Button } from '../../../ui';
  import type { SharedCase } from '../../../domain';
  import type { ConnectionStatus } from '../../../data/firestore/repository';
  import Decision from './Decision.svelte';
  import { useApp } from '../../../app/context.svelte';

  const app = useApp();
  let current = $state.raw<SharedCase | null | undefined>(undefined);
  let online = $state(navigator.onLine);
  let status = $state.raw<ConnectionStatus | null>(null);

  onMount(() => {
    const sync = () => { online = navigator.onLine; };
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
    };
  });
  $effect(() => {
    status = null;
    const repo = app.repo;
    if ('watchStatus' in repo && typeof repo.watchStatus === 'function') {
      return repo.watchStatus((value: ConnectionStatus) => { status = value; });
    }
  });
  $effect(() => {
    current = undefined;
    const technicianId = app.technicianId;
    if (!technicianId) { current = null; return; }
    return app.repo.subscribe('cases', { id: app.activeCaseId, technicianId }, records => {
      current = records[0] ?? null;
    });
  });
</script>

<div class="decision-screen">
  <h1>Decision</h1>
  {#if status?.released || status?.error}
    <Banner kind="attention" title="Case access unavailable">Reopen the service session to verify access.</Banner>
  {:else if current === undefined}
    <p role="status">Loading your cases…</p>
  {:else if current}
    {#if current.decision}
      {#key app.repo}
        {#key JSON.stringify([current.id, current.decision.decidedAt, current.decision.kind])}
          <Decision repository={app.repo} record={current} decision={current.decision}
            connected={online && (status?.online ?? true)} session={app.session} />
        {/key}
      {/key}
    {:else}
      <Banner kind="info" title="Decision pending">The approved case is waiting for a service decision.</Banner>
    {/if}
  {:else}
    <Banner kind="attention" title="Case unavailable">Open an assigned case with an approved service card.</Banner>
    <Button size="touch" href="#/tech/today">Back to today</Button>
  {/if}
</div>
