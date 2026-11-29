<script lang="ts">
  import { t } from '../lib/i18n/index.svelte';
  import Avatar from './Avatar.svelte';
  type Event = { id: string; initials: string; avatar?: string; title: string; detail?: string; time: string; emphasis?: boolean };
  let { events }: { events: Event[] } = $props();
</script>

<ol aria-label={t('ui.timeline.label')}>
  {#each events as event (event.id)}
    <li>
      <Avatar initials={event.initials} src={event.avatar} emphasis={event.emphasis} />
      <div><div class="headline"><strong>{event.title}</strong><span class="time">{event.time}</span></div>
        {#if event.detail}<p>{event.detail}</p>{/if}
      </div>
    </li>
  {/each}
</ol>

<style>
  ol { container: timeline / inline-size; list-style: none; display: grid; gap: var(--rb-s-3); margin: 0; padding: 0; color: var(--rb-ink); }
  li { display: grid; grid-template-columns: var(--rb-s-6) minmax(0, 1fr); gap: var(--rb-s-3); }
  .headline { display: flex; align-items: baseline; justify-content: space-between; gap: var(--rb-s-3); font: var(--rb-t-body); overflow-wrap: anywhere; }
  p, .time { margin: 0; color: var(--rb-ink-muted); font: var(--rb-t-caption); }
  .time { font-family: var(--rb-font-mono); white-space: nowrap; }
  @container timeline (width < 360px) {
    .headline { flex-direction: column; align-items: stretch; gap: var(--rb-s-1); }
  }
</style>
