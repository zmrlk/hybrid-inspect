<script lang="ts">
  import { pathFromHash, routes } from './router';
  import { activeRole, can } from './session.svelte';
  import { roleLabel, routeTitle, t } from '../lib/i18n/index.svelte';
  import ExportStatus from '../lib/drafts/ExportStatus.svelte';
  import TechShell from '../screens/tech/_shell/TechShell.svelte';
  import NetworkShell from '../screens/network/_shell/NetworkShell.svelte';

  let path = $state(pathFromHash(location.hash) ?? '/');
  $effect(() => {
    const sync = () => { path = pathFromHash(location.hash) ?? path; };
    addEventListener('hashchange', sync);
    return () => removeEventListener('hashchange', sync);
  });

  const route = $derived(routes.get(path));
  const Shell = $derived(route?.side === 'tech' ? TechShell : route?.side === 'network' ? NetworkShell : null);
  $effect(() => { document.title = route ? (route.path === '/' ? routeTitle(route) : `${routeTitle(route)} · RedactBay`) : `${t('app.notFoundPage')} · RedactBay`; });
</script>

{#snippet screen()}
  <ExportStatus visible={['/tech/capture', '/tech/check', '/tech/mask', '/tech/approve', '/tech/decision'].includes(path)} />
  {#if !route}
    <h1>{t('app.notFound')}</h1>
    <p><code>{path}</code> {t('app.notAScreen')} <a href="#/">{t('app.start')}</a></p>
  {:else if !can(route.permission)}
    <h1>{routeTitle(route)}</h1>
    <p>{t('app.roleDenied', roleLabel(activeRole()))}</p>
  {:else}
    <route.component {route} />
  {/if}
{/snippet}

{#if Shell}
  <Shell {path}>{@render screen()}</Shell>
{:else}
  <main class="public">{@render screen()}</main>
{/if}

<style>
  .public { max-width: 1280px; margin: 0 auto; padding: 32px clamp(16px, 3.25vw, 48px) 64px; }
  a:active { color: var(--k-textMuted); }
  a:focus-visible { outline: 2px solid var(--k-focus); outline-offset: 2px; }
  @media (prefers-reduced-motion: reduce) { * { transition: none; } }
</style>
