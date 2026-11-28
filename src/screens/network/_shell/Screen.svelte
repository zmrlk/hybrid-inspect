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
    { path: '/network/queue', icon: 'doc' },
    { path: '/network/devices', icon: 'chip' },
    { path: '/network/partners', icon: 'customers' },
    { path: '/network/library', icon: 'doc' },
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
        ? [{ href: '#' + path, label: path === '/network/queue' ? 'Cases & claims' : entry.title, icon, current: section === path }]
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
  <div class="tools">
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
  </div>
  <div class="pane">
    <main>
      {#if allowed}
        {@render children()}
      {:else}
        <section class="denied">
          {#if networkName}<p class="area">{networkName}</p>{/if}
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
  .workspace { display: grid; grid-template-columns: var(--rb-rail-width) minmax(0, 1fr); min-height: 100dvh; background: var(--rb-frame); color: var(--rb-ink); font: var(--rb-t-body); }
  .rail, .tools { grid-area: 1 / 1; }
  .rail { padding-bottom: var(--rb-nav-h); }
  .tools { align-self: end; padding: var(--rb-s-4) var(--rb-s-5); color: var(--rb-on-frame); }
  .role { position: relative; font: var(--rb-t-caption); }
  .role :global(summary) { min-height: var(--rb-hit-pointer); font: var(--rb-t-caption); }
  .role :global(fieldset) { left: 0; right: auto; bottom: 100%; color: var(--rb-ink); background: var(--rb-bg); }
  .pane { grid-area: 1 / 2; min-width: 0; border-radius: var(--rb-r-lg) 0 0 var(--rb-r-lg); margin: var(--rb-s-2) var(--rb-s-2) var(--rb-s-2) 0; background: var(--rb-bg); }
  .area { margin: 0; color: var(--rb-ink-muted); overflow-wrap: anywhere; }
  .menu-button, nav a { display: flex; align-items: center; gap: var(--rb-s-2); font: var(--rb-t-body-strong); }
  .menu-button { display: none; min-height: var(--rb-hit); border: none; background: transparent; color: inherit; cursor: pointer; padding: 0 var(--rb-s-2); }
  main { min-width: 0; padding: var(--rb-s-5); }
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
    .workspace { grid-template-columns: minmax(0,1fr); grid-template-rows: auto 1fr; }
    .rail { display: none; }
    .tools { display: flex; align-items: center; justify-content: space-between; padding: 0 var(--rb-s-4); min-height: var(--rb-hit); }
    .role { margin-left: auto; }
    .role :global(fieldset) { left: auto; right: 0; bottom: auto; }
    .role :global(label) { min-height: var(--rb-hit); }
    .pane { grid-area: 2 / 1; margin: 0; border-radius: 0; }
    main { padding: var(--rb-s-5) var(--rb-s-4); }
    .menu-button { display: flex; }
  }
</style>
