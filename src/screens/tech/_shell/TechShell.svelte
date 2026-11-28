<script lang="ts">
  import type { Snippet } from 'svelte';
  import RoleSwitcher from '../../../app/RoleSwitcher.svelte';
  import { can, type Permission } from '../../../app/session.svelte';

  let { path, children }: { path: string; children: Snippet } = $props();

  const items: { path: string; label: string; permission?: Permission; primary?: boolean }[] = [
    { path: '/tech/today', label: 'Today', permission: 'case.read_own' },
    { path: '/tech/customers', label: 'Customers', permission: 'customer.local' },
    { path: '/tech/capture', label: 'Capture', permission: 'case.capture', primary: true },
    { path: '/tech/messages', label: 'Messages', permission: 'message.send' },
    { path: '/tech/profile', label: 'Profile' },
  ];
</script>

<header class="bar">
  <a class="brand" href="#/">RedactBay</a>
  <RoleSwitcher />
</header>
<main class="content">{@render children()}</main>
<nav class="tabs" aria-label="Technician">
  {#each items.filter((i) => can(i.permission)) as item (item.path)}
    <a href={`#${item.path}`} class:primary={item.primary} aria-current={path === item.path ? 'page' : undefined}>{item.label}</a>
  {/each}
</nav>

<style>
  .bar { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 8px clamp(16px, 3.25vw, 48px); border-bottom: 1px solid var(--k-lineSubtle); background: var(--k-surface); }
  .brand { font: var(--t-section); color: var(--k-text); text-decoration: none; min-height: var(--hit); display: inline-flex; align-items: center; }
  .content { max-width: 1280px; margin: 0 auto; padding: 24px clamp(16px, 3.25vw, 48px) 96px; }
  .tabs { position: fixed; inset: auto 0 0 0; z-index: 100; display: grid; grid-template-columns: repeat(auto-fit, minmax(0, 1fr)); border-top: 1px solid var(--k-line); background: var(--k-surface); }
  .tabs a { display: flex; align-items: center; justify-content: center; min-height: 56px; font: var(--t-ui); color: var(--k-textMuted); text-decoration: none; }
  .tabs a[aria-current='page'] { color: var(--k-text); font-weight: 600; }
  .tabs a.primary { margin: 4px; border-radius: 999px; background: var(--k-action); color: var(--k-actionText); }
  .tabs a:active { background: var(--k-surfacePressed); }
  .tabs a.primary:active { background: var(--k-actionPressed); }
  a:focus-visible { outline: 2px solid var(--k-focus); outline-offset: 2px; }
  @media (prefers-reduced-motion: reduce) { * { transition: none; } }
</style>
