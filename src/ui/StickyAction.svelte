<!--
  @component
  The one primary action of a screen, stuck to the bottom of the scroll area so it stays
  reachable on long screens. On phones it rides above the fixed bottom navigation unless
  `nav={false}`. `note` is one line of context above the button; `secondary` is a link, never
  a second primary.
-->
<script lang="ts">
  import Button from './Button.svelte';
  import type { IconName } from './icons';

  type Secondary = { label: string; href?: string; onclick?: (event: MouseEvent) => void };
  type Props = {
    label: string; icon?: IconName; href?: string; onclick?: (event: MouseEvent) => void;
    disabled?: boolean; type?: 'button' | 'submit'; note?: string; secondary?: Secondary; nav?: boolean;
  };
  let { label, icon, href, onclick, disabled = false, type = 'button', note, secondary, nav = true }: Props = $props();
</script>

<div class="sticky" class:nav>
  {#if note}<p class="note">{note}</p>{/if}
  <Button variant="primary" size="touch" block {icon} {href} {onclick} {disabled} {type}>{label}</Button>
  {#if secondary}
    <Button variant="link" size="touch" block href={secondary.href} onclick={secondary.onclick}>{secondary.label}</Button>
  {/if}
</div>

<style>
  .sticky {
    position: sticky; z-index: 1; bottom: 0; display: grid; gap: var(--rb-s-2);
    padding-block: var(--rb-s-3) var(--rb-s-2); margin-top: var(--rb-s-2);
    background: linear-gradient(to bottom, transparent, var(--rb-bg) var(--rb-s-3));
  }
  .note { margin: 0; font: var(--rb-t-caption); color: var(--rb-ink-muted); overflow-wrap: anywhere; }
  @media (max-width: 760px) {
    .nav { bottom: calc(var(--rb-nav-h) + env(safe-area-inset-bottom)); }
  }
</style>
