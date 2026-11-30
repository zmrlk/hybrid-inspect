<!--
  @component
  Modal sheet on the native `<dialog>` element: focus trap, Escape and backdrop click close it.
  Rises from the bottom on phones and slides in from the right on wider screens, starting
  from where it sits. `footer` holds the actions; keep one primary button there.
-->
<script lang="ts">
  import { t } from '../lib/i18n/index.svelte';
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';

  let { open = $bindable(false), title, children, footer }: { open?: boolean; title: string; children: Snippet; footer?: Snippet } = $props();
  let dialog: HTMLDialogElement;
  const titleId = $props.id();

  $effect(() => {
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  });
</script>

<dialog
  bind:this={dialog}
  aria-labelledby={titleId}
  onclose={() => (open = false)}
  onclick={(e) => { if (e.target === dialog) open = false; }}
>
  <div class="sheet">
    <header>
      <h2 id={titleId}>{title}</h2>
      <button class="close" type="button" onclick={() => (open = false)} aria-label={t('ui.sheet.close')}><Icon name="x" size={20} /></button>
    </header>
    <div class="body">{@render children()}</div>
    {#if footer}<footer>{@render footer()}</footer>{/if}
  </div>
</dialog>

<style>
  dialog { overflow: clip; padding: 0; border: 0; background: transparent; max-width: none; max-height: none; margin: 0; inset: auto 0 0 0; width: 100%; color: var(--rb-ink); font: var(--rb-t-body); }
  dialog::backdrop { background: var(--rb-backdrop); }
  .sheet { display: flex; flex-direction: column; max-height: 85vh; background: var(--rb-surface); border-radius: var(--rb-r-lg) var(--rb-r-lg) 0 0; box-shadow: var(--rb-sh-sheet); }
  dialog[open] .sheet { animation: rise var(--rb-dur) var(--rb-ease-out); }
  header { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-3); padding: var(--rb-s-4) var(--rb-s-4) var(--rb-s-2) var(--rb-s-5); }
  h2 { font: var(--rb-t-title); }
  .close { display: grid; place-items: center; width: var(--rb-hit-pointer); height: var(--rb-hit-pointer); border: 0; border-radius: 50%; background: var(--rb-surface-strong); color: var(--rb-ink); cursor: pointer; }
  .close:active { background: var(--rb-line); }
  .close:focus-visible { outline: 2px solid var(--rb-focus); outline-offset: 2px; }
  .body { flex: 1 1 auto; min-height: 0; overflow: auto; padding: var(--rb-s-2) var(--rb-s-5) var(--rb-s-5); display: grid; gap: var(--rb-s-4); align-content: start; }
  footer { display: grid; gap: var(--rb-s-2); padding: var(--rb-s-3) var(--rb-s-5) var(--rb-s-5); box-shadow: 0 -1px 0 var(--rb-line-subtle); }
  @keyframes rise { from { transform: translateY(100%); } to { transform: translateY(0); } }
  @keyframes slide { from { transform: translateX(100%); } to { transform: translateX(0); } }
  @media (min-width: 761px) {
    dialog { inset: 0 0 0 auto; width: 480px; height: 100%; }
    .sheet { height: 100%; max-height: none; border-radius: var(--rb-r-lg) 0 0 var(--rb-r-lg); }
    dialog[open] .sheet { animation-name: slide; }
  }
  @media (prefers-reduced-motion: reduce) { dialog[open] .sheet { animation: none; } }
</style>
