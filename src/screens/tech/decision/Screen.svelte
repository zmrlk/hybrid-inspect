<script lang="ts">
  import { onMount } from 'svelte';
  import { Banner, Button } from '../../../ui';
  import type { SharedCase } from '../../../domain';
  import Decision from './Decision.svelte';
  import { demoDecisionSession, type DecisionSession } from './session';

  let { session = demoDecisionSession() }: { session?: DecisionSession } = $props();
  let cases = $state.raw<SharedCase[] | null>(null);
  let picked = $state<string | null>(null);
  let online = $state(navigator.onLine);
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
    cases = null;
    picked = null;
    return session.repository.subscribe('cases', { technicianId: session.technicianId }, value => { cases = value; });
  });
  const caseId = $derived(picked ?? session.caseId);
  const current = $derived(caseId ? cases?.find(c => c.id === caseId) : cases?.length === 1 ? cases[0] : null);
</script>

<h1>Decision</h1>
{#if cases === null}
  <p role="status">Loading your cases…</p>
{:else if current}
  {#if current.decision}
    {#key current.id}<Decision repository={session.repository} record={current} decision={current.decision} connected={online} />{/key}
  {:else}
    <Banner kind="info" title="Decision pending">The approved case is waiting for a service decision.</Banner>
  {/if}
{:else if caseId || cases.length === 0}
  <Banner kind="attention" title="Case unavailable">Open an assigned case with an approved service card.</Banner>
{:else}
  <h2>Choose a case</h2>
{/if}
{#if cases && cases.length > 1}
  <nav aria-label="Your cases">
    {#each cases as item (item.id)}
      <Button size="touch" onclick={() => { picked = item.id; }}>{item.payload.card.equipment ?? item.id}</Button>
    {/each}
  </nav>
{/if}

<style>
  h1 { color: var(--rb-ink-muted); font: var(--rb-t-body-strong); margin: 0 0 var(--rb-s-3); }
  nav { display: flex; flex-wrap: wrap; gap: var(--rb-s-2); margin-top: var(--rb-s-5); }
</style>
