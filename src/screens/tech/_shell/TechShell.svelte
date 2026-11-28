<script lang="ts">
  import type { Snippet } from 'svelte';
  import RoleSwitcher from '../../../app/RoleSwitcher.svelte';
  import { useApp } from '../../../app/context.svelte';
  import { routes } from '../../../app/router';
  import { shellState } from './shellState';

  let { path, children }: { path: string; children: Snippet } = $props();

  const app = useApp();
  let online = $state(navigator.onLine);
  const shell = $derived(shellState(app, routes, path, online));
</script>

<svelte:window bind:online />

<header class="bar">
  <a class="brand" href="#/">RedactBay</a>
  <RoleSwitcher />
</header>
<main class="content">
  {#if shell.queueStatus}<p role="status">{shell.queueStatus}</p>{/if}
  {@render children()}
</main>
<nav class="tabs" aria-label="Technician">
  {#each shell.tabs as item (item.href)}
    <a href={item.href} class:primary={item.href === '#/tech/capture'} aria-current={item.current ? 'page' : undefined}>{item.label}</a>
  {/each}
</nav>

<style>
  .bar { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 8px clamp(16px, 3.25vw, 48px); border-bottom: 1px solid var(--k-lineSubtle); background: var(--k-surface); }
  .brand { font: var(--t-section); color: var(--k-text); text-decoration: none; min-height: var(--hit); display: inline-flex; align-items: center; }
  .content { max-width: 1280px; margin: 0 auto; padding: 24px clamp(16px, 3.25vw, 48px) 96px; }
  .tabs { position: fixed; inset: auto 0 0 0; z-index: 100; display: grid; grid-template-columns: repeat(auto-fit, minmax(0, 1fr)); border-top: 1px solid var(--k-line); background: var(--k-surface); }
  .tabs a { display: flex; align-items: center; justify-content: center; min-height: 56px; font: var(--t-ui); color: var(--k-textMuted); text-decoration: none; }
  .tabs a[aria-current='page'] { color: var(--k-text); font-weight: 600; }
  .tabs a.primary { margin: 4px; border-radius: 999px; background: var(--k-action); color: var(--k-actionText); }
  .tabs a:active { background: var(--k-surfacePressed); }
  .tabs a.primary:active { background: var(--k-actionPressed); }
  a:focus-visible { outline: 2px solid var(--k-focus); outline-offset: 2px; }
  @media (prefers-reduced-motion: reduce) { * { transition: none; } }
</style>
