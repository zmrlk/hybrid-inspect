<script lang="ts">
  import type { Snippet } from 'svelte';
  import RoleSwitcher from '../../../app/RoleSwitcher.svelte';
  import { can, type Permission } from '../../../app/session.svelte';

  let { path, children }: { path: string; children: Snippet } = $props();

  const items: { path: string; label: string; permission: Permission }[] = [
    { path: '/network/queue', label: 'Cases and claims', permission: 'case.read_network' },
    { path: '/network/devices', label: 'Devices', permission: 'case.read_network' },
    { path: '/network/partners', label: 'Partners', permission: 'partner.manage' },
    { path: '/network/library', label: 'Library', permission: 'library.read' },
    { path: '/network/parts', label: 'Parts', permission: 'parts.read' },
    { path: '/network/metrics', label: 'Results', permission: 'metrics.read' },
    { path: '/network/admin', label: 'Admin', permission: 'membership.manage' },
  ];
</script>

<div class="layout">
  <nav class="menu" aria-label="Service network">
    <a class="brand" href="#/">RedactBay</a>
    {#each items.filter((i) => can(i.permission)) as item (item.path)}
      <a href={`#${item.path}`} aria-current={path.startsWith(item.path) ? 'page' : undefined}>{item.label}</a>
    {/each}
  </nav>
  <div class="main">
    <header class="bar"><RoleSwitcher /></header>
    <main class="content">{@render children()}</main>
  </div>
</div>

<style>
  .layout { display: grid; grid-template-columns: 220px minmax(0, 1fr); min-height: 100vh; }
  .menu { display: flex; flex-direction: column; gap: 4px; padding: 16px 12px; border-right: 1px solid var(--k-lineSubtle); background: var(--k-surface); }
  .menu a { display: flex; align-items: center; min-height: var(--hit); padding: 0 12px; border-radius: 12px; font: var(--t-ui); color: var(--k-textMuted); text-decoration: none; }
  .menu .brand { font: var(--t-section); color: var(--k-text); }
  .menu a[aria-current='page'] { background: var(--k-tabActive); color: var(--k-text); }
  .menu a:active { background: var(--k-surfacePressed); }
  a:focus-visible { outline: 2px solid var(--k-focus); outline-offset: 2px; }
  .bar { display: flex; justify-content: flex-end; padding: 8px clamp(16px, 3.25vw, 48px); border-bottom: 1px solid var(--k-lineSubtle); }
  .content { padding: 24px clamp(16px, 3.25vw, 48px) 64px; }
  @media (max-width: 760px) {
    .layout { grid-template-columns: 1fr; min-height: 0; }
    .menu { flex-direction: row; overflow-x: auto; border-right: 0; border-bottom: 1px solid var(--k-lineSubtle); }
    .menu a { flex: none; }
  }
  @media (prefers-reduced-motion: reduce) { * { transition: none; } }
</style>
