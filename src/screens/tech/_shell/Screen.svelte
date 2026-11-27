<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import RoleSwitcher from '../../../app/RoleSwitcher.svelte';
  import { can } from '../../../app/session.svelte';
  import { routes } from '../../../app/router';
  import { BottomBar, Icon, type IconName } from '../../../ui';

  let { path, children, pendingCaseCount }: {
    path: string;
    children: Snippet;
    pendingCaseCount: number | null;
  } = $props();

  const sections: { path: string; label: string; icon: IconName; detailPaths?: string[] }[] = [
    { path: '/tech/today', label: 'Today', icon: 'today', detailPaths: ['/tech/case', '/tech/close', '/tech/docs', '/tech/decision'] },
    { path: '/tech/customers', label: 'Customers', icon: 'customers' },
    { path: '/tech/messages', label: 'Messages', icon: 'messages' },
    { path: '/tech/profile', label: 'Profile', icon: 'profile' },
  ];
  const capturePath = '/tech/capture';
  const capturePaths = [capturePath, '/tech/check', '/tech/mask', '/tech/approve', '/tech/device', '/tech/legacy-intake'];
  const capture = $derived({ href: '#' + capturePath, label: 'Capture', current: capturePaths.includes(path) });
  const items = $derived(sections.filter(section => can(routes.get(section.path)?.permission)).map(section => ({
    href: '#' + section.path, label: section.label, icon: section.icon,
    current: section.path === path || section.detailPaths?.includes(path),
  })));

  let online = $state(navigator.onLine);
  onMount(() => {
    const update = () => { online = navigator.onLine; };
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  });
</script>

<div class="station">
  <header>
    <div class="toolbar">
      <a class="brand" href="#/">RedactBay</a>
      <RoleSwitcher />
    </div>
  </header>
  <main>
    {#if can('case.capture') && (!online || pendingCaseCount !== null)}
      <p class="sync" role="status">
        <Icon name={online ? 'send' : 'offline'} size={16} />
        {#if !online}<strong>Offline</strong>{/if}
        {#if pendingCaseCount !== null}
          <span>{pendingCaseCount} {pendingCaseCount === 1 ? 'case' : 'cases'} waiting to send</span>
        {:else}
          <span>Send queue unavailable</span>
        {/if}
      </p>
    {/if}
    {@render children()}
  </main>
  <footer>
    <div class="navigation">
      {#if can('case.capture')}
        <BottomBar label="Technician" {items} {capture} />
      {:else}
        <nav class="restricted" aria-label="Technician">
          {#each items as item (item.href)}
            <a href={item.href} aria-current={item.current ? 'page' : undefined}><Icon name={item.icon} />{item.label}</a>
          {/each}
        </nav>
      {/if}
    </div>
  </footer>
</div>

<style>
  .station { min-height: 100dvh; background: var(--rb-bg); color: var(--rb-ink); font: var(--rb-t-body); }
  header { border-bottom: 1px solid var(--rb-line); }
  .toolbar, main { max-width: 80rem; margin-inline: auto; padding-inline: clamp(var(--rb-s-4), 3.25vw, var(--rb-s-7)); }
  .toolbar { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-3); }
  .brand { display: inline-flex; align-items: center; min-height: var(--rb-hit); color: inherit; font: var(--rb-t-lead); text-decoration: none; }
  .brand:active, .restricted a:active { background: var(--rb-action-soft); }
  a:focus-visible { outline: 2px solid var(--rb-focus); outline-offset: 2px; }
  main { padding-top: var(--rb-s-5); padding-bottom: calc(var(--rb-nav-h) + var(--rb-s-7) + env(safe-area-inset-bottom)); overflow-wrap: anywhere; }
  .sync { display: flex; flex-wrap: wrap; align-items: center; gap: var(--rb-s-2); margin: 0 0 var(--rb-s-4); font: var(--rb-t-caption); font-variant-numeric: tabular-nums; color: var(--rb-ink-muted); }
  .sync strong { color: var(--rb-ink); }
  footer { position: fixed; inset: auto 0 0; z-index: 100; padding-bottom: env(safe-area-inset-bottom); background: var(--rb-surface); box-shadow: 0 -1px 0 var(--rb-line); }
  .navigation { max-width: 44rem; margin-inline: auto; }
  .restricted { display: flex; justify-content: center; gap: var(--rb-s-3); }
  .restricted a { display: grid; place-content: center; justify-items: center; min-width: var(--rb-hit); min-height: var(--rb-hit); font: var(--rb-t-caption); color: var(--rb-ink-muted); text-decoration: none; }
  .restricted a[aria-current] { color: var(--rb-ink); }
  @media (prefers-reduced-motion: reduce) { .station { scroll-behavior: auto; } }
</style>
