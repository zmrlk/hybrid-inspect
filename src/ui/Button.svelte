<!--
  @component
  Action button or link styled as one. A screen has at most one `primary` button; actions the
  user should not be drawn to are `link`. Renders `<a>` when `href` is given, otherwise `<button>`.
  `size="touch"` gives the 56 px field target; `block` stretches to the container width.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { AriaAttributes } from 'svelte/elements';
  import Icon from './Icon.svelte';
  import type { IconName } from './icons';

  type Props = Pick<AriaAttributes, 'aria-label' | 'aria-expanded' | 'aria-haspopup'> & {
    variant?: 'primary' | 'secondary' | 'destructive' | 'link' | 'quiet' | 'caption' | 'content';
    size?: 'pointer' | 'touch';
    block?: boolean;
    disabled?: boolean;
    href?: string;
    target?: '_blank';
    rel?: string;
    type?: 'button' | 'submit';
    icon?: IconName;
    onclick?: (event: MouseEvent) => void;
    children: Snippet;
  };

  let { variant = 'secondary', size = 'pointer', block = false, disabled = false, href, target, rel, type = 'button', icon, onclick, children, ...aria }: Props = $props();
</script>

{#if href && !disabled}
  <a class="rb-btn {variant} {size}" class:block {href} {target} {rel} {onclick} {...aria}>
    {#if icon}<Icon name={icon} size={size === 'touch' ? 24 : 20} />{/if}{@render children()}
  </a>
{:else}
  <button class="rb-btn {variant} {size}" class:block {type} {disabled} {onclick} {...aria}>
    {#if icon}<Icon name={icon} size={size === 'touch' ? 24 : 20} />{/if}{@render children()}
  </button>
{/if}

<style>
  .rb-btn {
    display: inline-flex; align-items: center; justify-content: center; gap: var(--rb-s-2);
    min-height: var(--rb-hit-pointer); padding: 0 var(--rb-s-4); border: 0; border-radius: var(--rb-r-pill);
    font: var(--rb-t-body-strong); text-decoration: none; cursor: pointer;
    transition: background-color var(--rb-dur-fast) var(--rb-ease), color var(--rb-dur-fast) var(--rb-ease);
  }
  .touch { min-height: var(--rb-hit); padding: 0 var(--rb-s-5); font: var(--rb-t-lead); }
  .block { width: 100%; }
  .primary { background: var(--rb-action); color: var(--rb-on-action); }
  .primary:active { background: var(--rb-ink-muted); }
  .secondary { background: var(--rb-action-soft); color: var(--rb-ink); box-shadow: inset 0 0 0 1px var(--rb-control-line); }
  .secondary:active { background: var(--rb-line); }
  .destructive { background: var(--rb-stop-bg); color: var(--rb-stop); box-shadow: inset 0 0 0 1px var(--rb-stop); }
  .destructive:active { background: var(--rb-action-soft); }
  .link { background: none; color: var(--rb-ink); padding: 0 var(--rb-s-1); text-decoration: underline; text-underline-offset: 4px; text-decoration-color: var(--rb-line); }
  .link:active { background: var(--rb-surface-strong); }
  .content { justify-content: flex-start; padding-inline: 0; text-align: start; text-decoration: none; color: inherit; background: transparent; border-radius: var(--rb-r-sm); }
  .content:active { background: var(--rb-surface-strong); }
  .quiet, .caption { background: transparent; color: inherit; padding-inline: var(--rb-s-2); min-width: var(--rb-hit-pointer); }
  .quiet { border-radius: var(--rb-r-sm); font: var(--rb-t-body-strong); }
  .caption { padding-inline: 0; color: var(--rb-ink-muted); font: var(--rb-t-caption); text-transform: uppercase; }
  .quiet:active, .caption:active { background: var(--rb-surface-strong); }
  @media (max-width: 760px) { .quiet, .caption { min-width: var(--rb-hit); min-height: var(--rb-hit); } }
  .rb-btn:disabled { background: var(--rb-disabled); color: var(--rb-on-disabled); box-shadow: none; cursor: not-allowed; }
  .link:disabled { background: none; }
  .rb-btn:focus-visible { outline: 2px solid var(--rb-focus); outline-offset: 2px; }
  @media (hover: hover) and (pointer: fine) {
    .secondary:hover:not(:disabled) { background: var(--rb-surface-strong); }
    .link:hover, .content:hover { background: var(--rb-surface); }
  }
  @media (prefers-reduced-motion: reduce) { .rb-btn { transition: none; } }
</style>
