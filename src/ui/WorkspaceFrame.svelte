<script lang="ts">
  import type { Snippet } from 'svelte';

  let { rail, tools, children }: { rail: Snippet; tools?: Snippet; children: Snippet } = $props();
</script>

<div class="frame" class:full={!!tools}>
  <div class="rail">{@render rail()}</div>
  {#if tools}<div class="tools">{@render tools()}</div>{/if}
  <div class="pane">{@render children()}</div>
</div>

<style>
  .frame { display: grid; grid-template-columns: var(--rb-rail-width) minmax(0, 1fr); border-radius: var(--rb-r-lg); background: var(--rb-frame); color: var(--rb-ink); font: var(--rb-t-body); }
  .full { min-height: 100dvh; border-radius: 0; }
  .rail, .tools { grid-area: 1 / 1; }
  .full .rail { padding-bottom: var(--rb-nav-h); }
  .tools { align-self: end; padding: var(--rb-s-4) var(--rb-s-5); font: var(--rb-t-caption); color: var(--rb-on-frame); }
  .tools :global(summary) { min-height: var(--rb-hit-pointer); font: var(--rb-t-caption); }
  .tools :global(fieldset) { background: var(--rb-bg); color: var(--rb-ink); }
  .pane { grid-area: 1 / 2; min-width: 0; border-radius: var(--rb-r-lg) 0 0 var(--rb-r-lg); margin: var(--rb-s-2) var(--rb-s-2) var(--rb-s-2) 0; background: var(--rb-bg); }
  @media (max-width: 760px) {
    .frame { grid-template-columns: minmax(0,1fr); grid-template-rows: auto 1fr; }
    .full .rail { display: none; }
    .tools { display: flex; align-items: center; justify-content: space-between; padding: 0 var(--rb-s-4); min-height: var(--rb-hit); }
    .pane { grid-area: 2 / 1; margin: 0; border-radius: 0; }
  }
</style>
