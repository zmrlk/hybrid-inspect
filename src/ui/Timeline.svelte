<script lang="ts">
  type Event = { id: string; initials: string; avatar?: string; title: string; detail?: string; time: string; emphasis?: boolean };
  let { events }: { events: Event[] } = $props();
</script>

<ol aria-label="Case activity">
  {#each events as event (event.id)}
    <li>
      <span class="actor" class:emphasis={event.emphasis}>{#if event.avatar}<img src={event.avatar} alt={event.initials} />{:else}{event.initials}{/if}</span>
      <div><div class="headline"><strong>{event.title}</strong><span class="time">{event.time}</span></div>
        {#if event.detail}<p>{event.detail}</p>{/if}
      </div>
    </li>
  {/each}
</ol>

<style>
  ol { container: timeline / inline-size; list-style: none; display: grid; gap: var(--rb-s-3); margin: 0; padding: 0; color: var(--rb-ink); }
  li { display: grid; grid-template-columns: var(--rb-s-6) minmax(0, 1fr); gap: var(--rb-s-3); }
  .actor { display: grid; place-items: center; height: var(--rb-s-6); border-radius: 50%; overflow: hidden; font: var(--rb-t-caption); font-weight: 600; background: var(--rb-surface-strong); }
  .actor img { width: 100%; height: 100%; object-fit: cover; }
  .emphasis { color: var(--rb-bg); background: var(--rb-ink); }
  .headline { display: flex; align-items: baseline; justify-content: space-between; gap: var(--rb-s-3); font: var(--rb-t-body); overflow-wrap: anywhere; }
  p, .time { margin: 0; color: var(--rb-ink-muted); font: var(--rb-t-caption); }
  .time { font-family: var(--rb-font-mono); white-space: nowrap; }
  @container timeline (width < 360px) {
    .headline { flex-direction: column; align-items: stretch; gap: var(--rb-s-1); }
  }
</style>
