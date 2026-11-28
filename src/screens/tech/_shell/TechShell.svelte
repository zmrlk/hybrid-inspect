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
  let nextId = $state(crypto.randomUUID());
  const destination = $derived(shell.tabs.find(tab => tab.label === 'Capture'));
  const capture = $derived.by(() => {
    if (!destination) return undefined;
    const url = new URL(location.href);
    url.searchParams.set('case', nextId);
    url.hash = destination.href;
    return { ...destination, href: url.href, onclick: startCase };
  });

  function startCase(event: MouseEvent) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    app.openCase(nextId);
    nextId = crypto.randomUUID();
    location.hash = '/tech/capture';
  }
</script>

<svelte:window bind:online />

<div class="shell">
  <main>
    {#if path === '/tech/today' && app.pendingCaseCount && app.pendingCaseCount > 0 && shell.queueStatus}
      <p role="status">{shell.queueStatus}</p>
    {/if}
    {@render children()}
    {#if path === '/tech/profile'}
      <div class="role">
        <a href="#/">RedactBay</a>
        {#if app.session.uid === app.session.ownerUid && app.session.roles.length > 1}
          <RoleSwitcher />
        {:else}
          <span>Role: {app.session.role.label}</span>
        {/if}
      </div>
    {/if}
  </main>
  <div class="dock"><BottomBar label="Technician" {items} {capture} /></div>
</div>

<style>
  .shell { min-height: 100dvh; background: var(--rb-bg); color: var(--rb-ink); font: var(--rb-t-body); }
  main { max-width: 1280px; margin: 0 auto; padding-inline: var(--rb-s-4); }
  main { padding-block: var(--rb-s-4) calc(var(--rb-nav-h) + var(--rb-s-5) + env(safe-area-inset-bottom)); }
  p { margin: 0 0 var(--rb-s-3); font: var(--rb-t-caption); color: var(--rb-ink-muted); }
  .dock { position: fixed; z-index: 100; inset: auto 0 0; padding-bottom: env(safe-area-inset-bottom); background: var(--rb-surface); }
  .dock :global(nav) { max-width: 640px; margin: auto; }
  .role { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-3); }
  .role a { display: inline-grid; align-items: center; min-height: var(--rb-hit); color: inherit; }
  .role a:active { color: var(--rb-ink-muted); }
  .role a:focus-visible { outline: 2px solid var(--rb-focus); }
  .role :global(summary) { min-height: var(--rb-hit-pointer); font: var(--rb-t-body); }
</style>
