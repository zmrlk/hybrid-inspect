<script lang="ts">
  import type { Snippet } from 'svelte';
  import RoleSwitcher from '../../../app/RoleSwitcher.svelte';
  import { useApp } from '../../../app/context.svelte';
  import type { Permission } from '../../../domain';
  import { SideNav, type IconName } from '../../../ui';

  let { path, children }: { path: string; children: Snippet } = $props();
  const { session } = useApp();
  const sections: { path: string; label: string; icon: IconName; permission: Permission }[] = [
    { path: '/network/queue', label: 'Cases & claims', icon: 'doc', permission: 'case.read_network' },
    { path: '/network/devices', label: 'Devices', icon: 'chip', permission: 'case.read_network' },
    { path: '/network/partners', label: 'Partners', icon: 'customers', permission: 'partner.manage' },
    { path: '/network/library', label: 'Library', icon: 'doc', permission: 'library.read' },
    { path: '/network/parts', label: 'Parts', icon: 'box', permission: 'parts.read' },
    { path: '/network/metrics', label: 'Results', icon: 'chart', permission: 'metrics.read' },
    { path: '/network/admin', label: 'Admin', icon: 'gear', permission: 'membership.manage' },
  ];
  const section = $derived(['/network/case', '/network/claim'].includes(path) ? '/network/queue' : path);
  const items = $derived(sections.filter(item => session.can(item.permission)).map(item => ({
    ...item, href: '#' + item.path, current: section === item.path,
  })));
</script>

<div class="layout">
  <SideNav brand="RedactBay Network" label="Service network" {items}>
    {#snippet footer()}<RoleSwitcher />{/snippet}
  </SideNav>
  <main>{@render children()}</main>
</div>

<style>
  .layout { min-height: 100dvh; display: grid; grid-template-columns: var(--rb-rail-width) minmax(0, 1fr); background: var(--rb-frame); font: var(--rb-t-body); }
  main { min-width: 0; margin: var(--rb-s-2) var(--rb-s-2) var(--rb-s-2) 0; padding: var(--rb-s-5); border-radius: var(--rb-r-lg) 0 0 var(--rb-r-lg); background: var(--rb-bg); color: var(--rb-ink); }
  .layout :global(.roles summary) { font: var(--rb-t-caption); color: var(--rb-on-frame); }
  .layout :global(.roles fieldset) { left: 0; right: auto; bottom: 100%; background: var(--rb-bg); color: var(--rb-ink); }
  @media (max-width: 760px) {
    .layout { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto 1fr; }
    main { margin: 0; padding: var(--rb-s-4); border-radius: 0; }
    .layout :global(.roles fieldset) { bottom: auto; }
    .layout :global(.roles summary), .layout :global(.roles label) { min-height: var(--rb-hit); }
  }
</style>
