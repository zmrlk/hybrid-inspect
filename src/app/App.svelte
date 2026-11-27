<script lang="ts">
  import { pathFromHash, routes } from './router';
  import { activeRole, can } from './session.svelte';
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
  $effect(() => { document.title = route ? (route.path === '/' ? route.title : `${route.title} · RedactBay`) : 'Not found · RedactBay'; });
</script>

{#snippet screen()}
  {#if !route}
    <h1>Screen not found</h1>
    <p><code>{path}</code> is not a screen. <a href="#/">Start</a></p>
  {:else if !can(route.permission)}
    <h1>{route.title}</h1>
    <p>The {activeRole().label} role cannot open this screen. Switch the role to continue.</p>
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
