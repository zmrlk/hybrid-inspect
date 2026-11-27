<script lang="ts">
  import type { ScreenRoute } from './router';

  let { route }: { route: ScreenRoute } = $props();
</script>

<h1>{route.title}</h1>
<p class="note">Empty screen. Slice {route.slice} builds it in <code>src/screens{route.path}/</code>.</p>

<style>
  h1 { font: var(--t-title); letter-spacing: -0.025em; }
  .note { margin-top: 8px; color: var(--k-textMuted); font: var(--t-body); }
</style>
