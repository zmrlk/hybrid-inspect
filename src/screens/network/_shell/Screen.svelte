<script lang="ts">
  import type { Snippet } from 'svelte';
  import { useApp } from '../../../app/context.svelte';
  import { routes } from '../../../app/router';
  import RoleSwitcher from '../../../app/RoleSwitcher.svelte';
  import { Banner, Button, Icon, Sheet, SideNav, type IconName, type NavItem } from '../../../ui';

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

  const sections: { path: string; icon: IconName }[] = [
    { path: '/network/queue', icon: 'cases' },
    { path: '/network/devices', icon: 'device' },
    { path: '/network/partners', icon: 'partners' },
    { path: '/network/library', icon: 'book' },
    { path: '/network/parts', icon: 'box' },
    { path: '/network/metrics', icon: 'chart' },
    { path: '/network/admin', icon: 'gear' },
  ];
  const casesGroup = ['/network/case', '/network/claim', '/network/dispatch'];
  const section = $derived(casesGroup.includes(path) ? '/network/queue' : path);
  const route = $derived(routes.get(path));
  const networkRole = $derived(memberHere && session.role.side === 'network' && session.sides.includes('network'));
  const allowed = $derived(networkRole && route?.side === 'network' && session.can(route.permission));
  const items: NavItem[] = $derived.by(() => {
    if (!networkRole) return [];
    return sections.flatMap(({ path, icon }) => {
      const entry = routes.get(path);
      return entry && session.can(entry.permission)
        ? [{ href: '#' + path, label: entry.title, icon, current: section === path }]
        : [];
    });
  });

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

<div class="workspace">
  <div class="rail">
    <SideNav brand="RedactBay Network" label="Service network" {items} />
  </div>
  <div class="pane">
    <header>
      <div class="area"><Icon name="partners" size={20} /><span>{networkName || 'Service network'}</span></div>
      {#if items.length}
        <button class="menu-button" type="button" aria-haspopup="dialog" onclick={() => (menuOpen = true)}>
          <Icon name="cases" size={20} />Menu
        </button>
      {/if}
      <div class="role" onchange={() => {
        if (session.role.side === 'technician') location.hash = '/tech/today';
      }}>
        {#if memberHere && session.uid === session.ownerUid && session.roles.length > 1}
          <RoleSwitcher />
        {:else}
          Role: {session.role.label}
        {/if}
      </div>
    </header>
    <main>
      {#if allowed}
        {@render children()}
      {:else}
        <section class="denied">
          <h1>{route?.title ?? 'Service network'}</h1>
          <Banner kind="attention" title="Access restricted">
            The {session.role.label} role cannot open this screen.
          </Banner>
          {#if items[0]}
            <Button size="touch" href={items[0].href}>Go to {items[0].label}</Button>
          {:else}
            <Button size="touch" href="#/">Choose workspace</Button>
          {/if}
        </section>
      {/if}
    </main>
  </div>
</div>

<Sheet title="Service network" bind:open={menuOpen}>
  <nav aria-label="Service network menu">
    {#each items as item (item.href)}
      <a href={item.href} aria-current={item.current ? 'page' : undefined} onclick={() => (menuOpen = false)}>
        <Icon name={item.icon} size={20} />{item.label}
      </a>
    {/each}
  </nav>
</Sheet>

<style>
  .workspace { display: grid; grid-template-columns: auto minmax(0, 1fr); min-height: 100dvh; background: var(--rb-bg); color: var(--rb-ink); font: var(--rb-t-body); }
  .pane { min-width: 0; }
  header { display: flex; align-items: center; gap: var(--rb-s-4); padding: var(--rb-s-2) var(--rb-s-6); border-bottom: 1px solid var(--rb-line-subtle); }
  .area, .menu-button, nav a { display: flex; align-items: center; gap: var(--rb-s-2); font: var(--rb-t-body-strong); }
  .area { min-width: 0; color: var(--rb-ink-muted); overflow-wrap: anywhere; }
  .role { display: flex; min-height: var(--rb-hit); align-items: center; min-width: 0; margin-left: auto; overflow-wrap: anywhere; }
  .menu-button { display: none; min-height: var(--rb-hit); border: none; background: transparent; color: var(--rb-ink); cursor: pointer; padding: 0 var(--rb-s-2); }
  main { min-width: 0; padding: var(--rb-s-6); }
  .denied { display: grid; gap: var(--rb-s-4); max-width: 42rem; justify-items: start; }
  h1 { font: var(--rb-t-display); }
  nav { display: grid; gap: var(--rb-s-1); }
  nav a { min-height: var(--rb-hit); padding: var(--rb-s-3); border-radius: var(--rb-r-sm); text-decoration: none; color: var(--rb-ink); }
  nav a[aria-current='page'], nav a:active, .menu-button:active { background: var(--rb-surface-strong); }
  :is(nav a, .menu-button):focus-visible { outline: 2px solid var(--rb-focus); outline-offset: 2px; }
  @media (hover: hover) and (pointer: fine) {
    nav a:hover, .menu-button:hover { background: var(--rb-surface); }
  }
  @media (prefers-reduced-motion: no-preference) {
    nav a, .menu-button { transition: background-color var(--rb-dur-fast) var(--rb-ease); }
  }
  @media (max-width: 760px) {
    .workspace { grid-template-columns: minmax(0, 1fr); }
    .rail { display: none; }
    header { flex-wrap: wrap; gap: 0 var(--rb-s-3); padding: var(--rb-s-1) var(--rb-s-4); }
    .area { flex-basis: 100%; padding-top: var(--rb-s-3); }
    main { padding: var(--rb-s-5) var(--rb-s-4); }
    .menu-button { display: flex; }
  }
</style>
