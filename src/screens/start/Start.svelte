<script lang="ts">
  import { session } from '../../app/session.svelte';
</script>

<h1>RedactBay</h1>
<p class="lead">Choose a side of the demo sandbox.</p>
<div class="entries">
  <a href="#/tech/today" onclick={() => (session.roleId = 'tech_owner')}>Technician</a>
  <a href="#/network/queue" onclick={() => (session.roleId = 'net_admin')}>Service network</a>
</div>

<style>
  h1 { font: var(--t-title); letter-spacing: -0.025em; }
  .lead { margin-top: 8px; font: var(--t-body); color: var(--k-textMuted); }
  .entries { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 24px; }
  .entries a { display: inline-flex; align-items: center; min-height: var(--hit); padding: 0 24px; border-radius: 999px; background: var(--k-action); color: var(--k-actionText); font: var(--t-ui); text-decoration: none; }
  .entries a + a { background: var(--k-surface); color: var(--k-text); border: 1px solid var(--k-lineControl); }
  .entries a:active { background: var(--k-actionPressed); }
  .entries a + a:active { background: var(--k-surfacePressed); }
  a:focus-visible { outline: 2px solid var(--k-focus); outline-offset: 2px; }
  @media (prefers-reduced-motion: reduce) { * { transition: none; } }
</style>
