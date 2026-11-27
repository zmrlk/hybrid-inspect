<!--
  @component
  Action button or link styled as one. A screen has at most one `primary` button; actions the
  user should not be drawn to are `link`. Renders `<a>` when `href` is given, otherwise `<button>`.
  `size="touch"` gives the 56 px field target; `block` stretches to the container width.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  import type { IconName } from './icons';

  type Props = {
    variant?: 'primary' | 'secondary' | 'destructive' | 'link';
    size?: 'pointer' | 'touch';
    block?: boolean;
    disabled?: boolean;
    href?: string;
    type?: 'button' | 'submit';
    icon?: IconName;
    onclick?: (event: MouseEvent) => void;
    children: Snippet;
  };

  let { variant = 'secondary', size = 'pointer', block = false, disabled = false, href, type = 'button', icon, onclick, children }: Props = $props();
</script>

{#if href && !disabled}
  <a class="btn {variant} {size}" class:block {href} {onclick}>
    {#if icon}<Icon name={icon} size={size === 'touch' ? 24 : 20} />{/if}{@render children()}
  </a>
{:else}
  <button class="btn {variant} {size}" class:block {type} {disabled} {onclick}>
    {#if icon}<Icon name={icon} size={size === 'touch' ? 24 : 20} />{/if}{@render children()}
  </button>
{/if}

<style>
  .btn {
    display: inline-flex; align-items: center; justify-content: center; gap: var(--rb-s-2);
    min-height: var(--rb-hit-pointer); padding: 0 var(--rb-s-4); border: 0; border-radius: var(--rb-r-pill);
    font: var(--rb-t-body-strong); text-decoration: none; cursor: pointer;
    transition: background-color var(--rb-dur-fast) var(--rb-ease), color var(--rb-dur-fast) var(--rb-ease);
  }
  .touch { min-height: var(--rb-hit); padding: 0 var(--rb-s-5); font: var(--rb-t-lead); }
  .block { width: 100%; }
  .primary { background: var(--rb-action); color: var(--rb-on-action); }
  .primary:active { background: var(--rb-ink-muted); }
  .secondary { background: var(--rb-surface); color: var(--rb-ink); box-shadow: inset 0 0 0 1px var(--rb-line), var(--rb-sh-card); }
  .secondary:active { background: var(--rb-surface-strong); }
  .destructive { background: var(--rb-surface); color: var(--rb-stop); box-shadow: inset 0 0 0 1px var(--rb-stop); }
  .destructive:active { background: var(--rb-stop-bg); }
  .link { background: none; color: var(--rb-ink); padding: 0 var(--rb-s-1); text-decoration: underline; text-underline-offset: 4px; text-decoration-color: var(--rb-line); }
  .link:active { background: var(--rb-surface-strong); }
  .btn:disabled { background: var(--rb-disabled); color: var(--rb-on-disabled); box-shadow: none; cursor: not-allowed; }
  .btn:focus-visible { outline: 2px solid var(--rb-focus); outline-offset: 2px; }
  @media (hover: hover) and (pointer: fine) {
    .secondary:hover:not(:disabled), .link:hover { background: var(--rb-surface-strong); }
  }
  @media (prefers-reduced-motion: reduce) { .btn { transition: none; } }
</style>
