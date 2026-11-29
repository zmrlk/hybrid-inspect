<script lang="ts">
  import type { Snippet } from 'svelte';
  import { fromStore } from 'svelte/store';
  import { useApp } from '../../../app/context.svelte';
  import { menuRoutes } from '../../../app/router';
  import { BottomBar, TechnicianFrame, type IconName } from '../../../ui';
  import { t } from '../../../lib/i18n/index.svelte';
  import { shellState } from './shellState';
  import { unreadMessageCount } from '../messages/inbox';

  let { path, children }: { path: string; children: Snippet } = $props();
  const app = useApp();
  const shell = $derived(shellState(app, menuRoutes, path));
  const icons: Record<string, IconName> = {
    '#/tech/today': 'home', '#/tech/customers': 'customers', '#/tech/messages': 'messages', '#/tech/profile': 'profile',
  };
  const technicianId = $derived(app.session.role.side === 'technician' && app.session.can('case.read_own') ? app.technicianId : null);
  const unread = $derived(fromStore(unreadMessageCount(app.repo, app.session.uid, technicianId)));
  const items = $derived(shell.tabs.filter(tab => tab.href !== '#/tech/capture').map(tab => ({
    ...tab, icon: icons[tab.href], badge: tab.href === '#/tech/messages' ? unread.current : undefined,
  })));
  let nextId = $state(crypto.randomUUID());
  const destination = $derived(shell.tabs.find(tab => tab.href === '#/tech/capture'));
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

<TechnicianFrame station={path === '/tech/device' || path.startsWith('/tech/device/')}>
  {@render children()}
  {#snippet navigation()}<BottomBar label={t('shell.tech.label')} {items} {capture} />{/snippet}
</TechnicianFrame>
