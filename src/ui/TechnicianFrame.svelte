<script lang="ts">
  import type { Snippet } from 'svelte';

  let { children, navigation, embedded = false, station = false }: {
    children: Snippet; navigation: Snippet; embedded?: boolean; station?: boolean;
  } = $props();
</script>

<div class="frame" class:embedded class:station>
  <svelte:element this={embedded ? 'div' : 'main'} class="content">{@render children()}</svelte:element>
  <div class="dock">{@render navigation()}</div>
</div>

<style>
  .frame { min-width: 0; min-height: 100dvh; background: var(--rb-bg); color: var(--rb-ink); font: var(--rb-t-body); }
  .content { max-width: 1280px; margin-inline: auto; padding: var(--rb-s-2) var(--rb-s-4) calc(var(--rb-nav-h) + var(--rb-s-5) + env(safe-area-inset-bottom)); }
  .dock { position: fixed; z-index: 100; inset: auto 0 0; padding-bottom: env(safe-area-inset-bottom); background: var(--rb-surface); }
  /* Pinned to the window: scrolling a case into view moves the content, never the bar off the bottom edge. */
  .frame:not(.station, .embedded) { position: fixed; inset: 0; display: grid; grid-template-rows: minmax(0, 1fr) auto; }
  .frame:not(.station, .embedded) .content { width: 100%; box-sizing: border-box; overflow-y: auto; padding-bottom: var(--rb-s-5); }
  .frame:not(.station, .embedded) .dock { position: static; border-top: 1px solid var(--rb-line); }
  /* The band carries the divider across the window, so the narrower bar inside it does not draw a second, shorter one. */
  .frame:not(.station, .embedded) .dock :global(nav:not(.floating)) { border-top-color: transparent; }
  .dock :global(nav) { max-width: 640px; margin-inline: auto; }
  /* A floating bar shows the page around it, so the dock band disappears and only the pill takes taps. */
  .dock:has(:global(nav.floating)) { background: transparent; pointer-events: none; }
  .dock :global(nav.floating) { pointer-events: auto; }
  .embedded { min-height: 0; border: 1px solid var(--rb-line); border-radius: var(--rb-r-xl); overflow: clip; }
  .embedded .content { padding: var(--rb-s-4); }
  .embedded .dock { position: static; padding: 0; }
  @media (min-width: 761px) {
    .station .content { max-width: none; padding: 0; }
    .station .dock { display: none; }
  }
  @media (max-width: 760px) {
    .embedded { border: 0; border-radius: 0; }
    .embedded .content { padding-inline: 0; }
  }
</style>
