<script lang="ts">
  import type { Snippet } from 'svelte';
  import { fromStore } from 'svelte/store';
  import { useApp } from '../../../app/context.svelte';
  import { menuRoutes } from '../../../app/router';
  import { BottomBar, type IconName } from '../../../ui';
  import { shellState } from './shellState';
  import { unreadMessageCount } from '../messages/inbox';

  let { path, children }: { path: string; children: Snippet } = $props();
  const app = useApp();
  const shell = $derived(shellState(app, menuRoutes, path));
  const icons: Record<string, IconName> = {
    Today: 'home', Customers: 'customers', Messages: 'messages', Profile: 'profile',
  };
  const technicianId = $derived(app.session.role.side === 'technician' && app.session.can('case.read_own') ? app.technicianId : null);
  const unread = $derived(fromStore(unreadMessageCount(app.repo, app.session.uid, technicianId)));
  const items = $derived(shell.tabs.filter(tab => tab.label !== 'Capture').map(tab => ({
    ...tab, icon: icons[tab.label], badge: tab.label === 'Messages' ? unread.current : undefined,
  })));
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

<div class="shell" class:station={path === '/tech/device' || path.startsWith('/tech/device/')}>
  <main>
    {@render children()}
  </main>
  <div class="dock"><BottomBar label="Technician" {items} {capture} /></div>
</div>

<style>
  .shell { min-height: 100dvh; background: var(--rb-bg); color: var(--rb-ink); font: var(--rb-t-body); }
  main { max-width: 1280px; margin: 0 auto; padding-inline: var(--rb-s-4); }
  main { padding-block: var(--rb-s-4) calc(var(--rb-nav-h) + var(--rb-s-5) + env(safe-area-inset-bottom)); }
  .dock { position: fixed; z-index: 100; inset: auto 0 0; padding-bottom: env(safe-area-inset-bottom); background: var(--rb-surface); }
  .dock :global(nav) { max-width: 640px; margin: auto; }
  @media (min-width: 761px) {
    .station main { max-width: none; padding: 0; }
    .station .dock { display: none; }
  }
</style>
