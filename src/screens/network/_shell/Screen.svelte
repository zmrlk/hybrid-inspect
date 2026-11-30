<script lang="ts">
  import type { Snippet } from 'svelte';
  import { useApp } from '../../../app/context.svelte';
  import { menuRoutes, routes } from '../../../app/router';
  import RoleSwitcher from '../../../app/RoleSwitcher.svelte';
  import LanguageSwitch from '../../../lib/i18n/LanguageSwitch.svelte';
  import { roleLabel, routeTitle, t } from '../../../lib/i18n/index.svelte';
  import { Banner, Button, Sheet, SideNav, Text, WorkspaceFrame, type IconName, type NavItem } from '../../../ui';

  let { path, children }: { path: string; children: Snippet } = $props();
  const app = useApp();
  const session = app.session;
  const memberHere = $derived(session.uid === session.membership.uid && session.demoId === app.repo.demoId);
  let networkName = $state('');
  $effect(() => {
    networkName = '';
    if (!memberHere) return;
    return app.repo.subscribeDoc('networks', session.membership.networkId, network => {
      networkName = network?.name ?? '';
    });
  });
  let menuOpen = $state(false);

  // Detail pages belong to the queue. Other implemented network destinations get their own link.
  const caseDetails = new Set(['/network/case', '/network/claim']);
  const icons = new Map<string, IconName>([
    ['/network/queue', 'doc'], ['/network/dispatch', 'today'], ['/network/devices', 'chip'], ['/network/partners', 'customers'],
    ['/network/library', 'doc'], ['/network/parts', 'box'], ['/network/metrics', 'chart'], ['/network/admin', 'gear'],
  ]);
  const sections = [...new Set([...icons.keys(), ...menuRoutes.keys()])]
    .map(path => menuRoutes.get(path))
    .filter(entry => entry !== undefined)
    .filter(entry => entry.path === '/how' || (entry.side === 'network' && !caseDetails.has(entry.path)));
  const section = $derived(caseDetails.has(path) ? '/network/queue' : path);
  const route = $derived(routes.get(path));
  const networkRole = $derived(memberHere && session.role.side === 'network' && session.sides.includes('network'));
  const allowed = $derived(networkRole && route?.side === 'network' && session.can(route.permission));
  const visible = $derived(networkRole ? sections.filter(entry => session.can(entry.permission)) : []);
  let counts = $state.raw<Record<string, number>>({});

  $effect(() => {
    const totals = $state<Record<string, number>>({});
    counts = totals;
    const repo = app.repo;
    const networkId = session.membership.networkId;
    const subscriptions = visible.map(({ path }) => {
      if (path === '/network/queue') return repo.subscribe('cases', {}, cases => { totals[path] = cases.length; });
      if (path === '/network/devices') return repo.subscribe('devices', { networkId }, devices => { totals[path] = devices.length; });
      if (path === '/network/library') return repo.subscribe('docLibrary', { networkId }, docs => {
        totals[path] = docs.filter(doc => doc.status === 'verified').length;
      });
    });
    return () => subscriptions.forEach(stop => stop?.());
  });

  const items: NavItem[] = $derived(visible.map(entry => ({
    href: '#' + entry.path, label: routeTitle(entry), icon: icons.get(entry.path) ?? 'doc',
    count: counts[entry.path], current: section === entry.path,
  })));

  $effect(() => {
    const closeMenu = () => { menuOpen = false; };
    const desktop = matchMedia('(min-width: 761px)');
    window.addEventListener('hashchange', closeMenu);
    desktop.addEventListener('change', closeMenu);
    return () => {
      window.removeEventListener('hashchange', closeMenu);
      desktop.removeEventListener('change', closeMenu);
    };
  });
</script>

<WorkspaceFrame>
  {#snippet rail()}
    <SideNav brand={t('shell.network.brand')} label={t('shell.network.label')} {items} />
  {/snippet}
  {#snippet tools()}
    {#if items.length}
      <div class="menu-button"><Button variant="quiet" icon="cases" aria-haspopup="dialog" onclick={() => (menuOpen = true)}>{t('shell.network.menu')}</Button></div>
    {/if}
    <div class="language"><LanguageSwitch /></div>
    <div class="role" onchange={() => {
      if (session.role.side === 'technician') location.hash = '/tech/today';
    }}>
      {#if memberHere && session.uid === session.ownerUid && session.roles.length > 1}
        <RoleSwitcher />
      {:else}
        {t('role.current', roleLabel(session.role))}
      {/if}
    </div>
  {/snippet}
  <main>
    {#if allowed}
      {@render children()}
    {:else}
      <section class="denied">
        {#if networkName}<Text as="p" variant="body" tone="muted">{networkName}</Text>{/if}
        <Text as="h1" variant="display">{route ? routeTitle(route) : t('shell.network.label')}</Text>
        <Banner kind="attention" title={t('shell.network.deniedTitle')}>
          {t('shell.network.denied', roleLabel(session.role))}
        </Banner>
        {#if items[0]}
          <Button size="touch" href={items[0].href}>{t('shell.network.goTo', items[0].label)}</Button>
        {:else}
          <Button size="touch" href="#/">{t('shell.network.chooseWorkspace')}</Button>
        {/if}
      </section>
    {/if}
  </main>
</WorkspaceFrame>

<Sheet title={t('shell.network.label')} bind:open={menuOpen}>
  <SideNav sheet label={t('shell.network.menuLabel')} {items} onnavigate={() => menuOpen = false} />
</Sheet>

<style>
  .role { position: relative; }
  .role :global(fieldset) { left: 0; right: auto; bottom: 100%; }
  .menu-button { display: none; }
  main { min-width: 0; padding: var(--rb-s-5); }
  .denied { display: grid; gap: var(--rb-s-4); max-width: 42rem; justify-items: start; }
  @media (max-width: 760px) {
    .role { margin-left: auto; }
    .role :global(fieldset) { left: auto; right: 0; bottom: auto; }
    .role :global(label) { min-height: var(--rb-hit); }
    main { padding: var(--rb-s-5) var(--rb-s-4); }
    .menu-button { display: flex; }
  }
</style>
