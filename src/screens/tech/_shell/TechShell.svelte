<script lang="ts">
  import type { Snippet } from 'svelte';
  import RoleSwitcher from '../../../app/RoleSwitcher.svelte';
  import { useApp } from '../../../app/context.svelte';
  import { routes } from '../../../app/router';
  import { BottomBar, type IconName } from '../../../ui';
  import { shellState } from './shellState';

  let { path, children }: { path: string; children: Snippet } = $props();
  const app = useApp();
  let online = $state(navigator.onLine);
  const shell = $derived(shellState(app, routes, path, online));
  const icons: Record<string, IconName> = {
    Today: 'today', Customers: 'customers', Messages: 'messages', Profile: 'profile',
  };
  const items = $derived(shell.tabs.filter(tab => tab.label !== 'Capture').map(tab => ({ ...tab, icon: icons[tab.label] })));
  const capture = $derived(shell.tabs.find(tab => tab.label === 'Capture'));
</script>

<svelte:window bind:online />

<div class="shell">
  <header>
    <a href="#/">RedactBay</a>
    <RoleSwitcher />
  </header>
  <main>
    {#if shell.queueStatus}<p role="status">{shell.queueStatus}</p>{/if}
    {@render children()}
  </main>
  <div class="dock"><BottomBar label="Technician" {items} {capture} /></div>
</div>

<style>
  .shell { min-height: 100dvh; background: var(--rb-bg); color: var(--rb-ink); font: var(--rb-t-body); }
  header, main { max-width: 1280px; margin: 0 auto; padding-inline: var(--rb-s-4); }
  header { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--rb-line); }
  header a { display: inline-flex; align-items: center; min-height: var(--rb-hit); color: inherit; font: var(--rb-t-lead); text-decoration: none; }
  header a:active { color: var(--rb-ink-muted); }
  header a:focus-visible { outline: 2px solid var(--rb-focus); }
  main { padding-block: var(--rb-s-4) calc(var(--rb-nav-h) + var(--rb-s-5) + env(safe-area-inset-bottom)); }
  p { margin: 0 0 var(--rb-s-3); font: var(--rb-t-caption); color: var(--rb-ink-muted); }
  .dock { position: fixed; z-index: 100; inset: auto 0 0; padding-bottom: env(safe-area-inset-bottom); background: var(--rb-surface); }
  .dock :global(nav) { max-width: 640px; margin: auto; }
  header :global(summary) { min-height: var(--rb-hit-pointer); font: var(--rb-t-body); }
</style>
