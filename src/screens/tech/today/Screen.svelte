<script lang="ts">
  import { onMount } from 'svelte';
  import { createToday, statusLabels, visitTime } from './today.svelte';

  const today = createToday();
  $effect(today.load);
  onMount(today.watchDay);
</script>

<svelte:window onoffline={today.connectionChanged} ononline={today.connectionChanged} onfocus={today.refresh} />
<h1>Today</h1>
{#if today.canCapture}<button onclick={today.newCase}>New case</button>{/if}
{#if !today.online}<p role="status">You're offline</p>{/if}
{#if today.pendingCount === null}<p role="status">Pending case count unavailable</p>{/if}

<h2>Visit schedule</h2>
{#if !today.technicianId}
  <p>No technician assigned</p>
{:else if today.failed}
  <p role="alert">Couldn’t load your visits</p><button onclick={today.refresh}>Retry</button>
{:else if !today.visits}
  <p role="status">Loading visits…</p>
{:else if !today.visits.length}
  <p>No visits scheduled today</p>
{:else}
  <ol>
    {#each today.visits as row (row.visit.id)}
      <li>
        {#if row === today.nextVisit}{row.visit.status === 'on_site' ? 'Current visit' : 'Next visit'}{/if}
        <time datetime={row.visit.plannedStart}>{visitTime(row.visit.plannedStart)}</time>
        {statusLabels[row.visit.status]}
        <p>{row.model ?? 'Device details unavailable'}</p>
        <p>{row.symptom ?? 'Work order details unavailable'}</p>
        <button onclick={() => today.openVisit(row)}>Open visit</button>
        {#if row.address}
          <a href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(row.address)}
            target="_blank" rel="noopener noreferrer" aria-label={'Open in Maps: ' + row.address}>{row.address}</a>
        {/if}
      </li>
    {/each}
  </ol>
{/if}

<aside aria-label="Sync status">
  {#if today.pendingCount !== null}
    <p><span>{today.pendingCount}</span> {today.pendingCount === 1 ? 'case' : 'cases'} waiting to send</p>
  {/if}
  <dl>
    <dt>Last schedule refresh</dt><dd>{today.lastRefresh}</dd>
    <dt>{today.syncLabel}</dt><dd>{today.lastSync}</dd>
  </dl>
  <button onclick={today.refresh}>Refresh schedule</button>
</aside>
