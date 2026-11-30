<!--
  @component
  Labelled text input or textarea with hint and error. The label is always visible; the error
  replaces the hint and is announced. No native select or date input: pick lists are separate
  components.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  import type { IconName } from './icons';

  type Props = {
    label: string;
    value?: string;
    hint?: string;
    error?: string;
    type?: 'text' | 'search' | 'number' | 'tel' | 'email';
    multiline?: boolean;
    placeholder?: string;
    disabled?: boolean;
    mono?: boolean;
    inline?: boolean;
    trailing?: Snippet;
    /** Pill search box; the label stays for assistive technology only. */
    search?: boolean;
    icon?: IconName;
    oninput?: (event: Event) => void;
  };

  let { label, value = $bindable(''), hint, error, type = 'text', multiline = false, placeholder, disabled = false, mono = false, search = false, icon = 'search', inline = false, trailing, oninput }: Props = $props();
  const id = $props.id();
</script>

<div class="rb-field" class:invalid={Boolean(error)} class:search>
  <div class="field-body" class:inline class:with-trailing={Boolean(trailing)}>
    <div class="entry">
      <label for={id} class="caption" class:visually-hidden={search}>{label}</label>
      {#if multiline}
        <span class="multiline">
          <span class="measure" class:mono aria-hidden="true">{value || placeholder || ''}{' '}</span>
          <textarea {id} bind:value {placeholder} {disabled} class:mono rows="1" aria-invalid={Boolean(error)} aria-describedby={hint || error ? `${id}-note` : undefined} {oninput}></textarea>
        </span>
      {:else}
        {#if search}<span class="search-icon"><Icon name={icon} size={16} /></span>{/if}
        <input {id} {type} bind:value {placeholder} {disabled} class:mono aria-invalid={Boolean(error)} aria-describedby={hint || error ? `${id}-note` : undefined} {oninput} />
      {/if}
    </div>
    {#if trailing}<div class="trailing">{@render trailing()}</div>{/if}
  </div>
  {#if error}
    <span class="note error" id="{id}-note" role="alert">{error}</span>
  {:else if hint}
    <span class="note" id="{id}-note">{hint}</span>
  {/if}
</div>

<style>
  .rb-field { font: var(--rb-t-body); display: grid; gap: var(--rb-s-2); min-width: 0; }
  .field-body, .entry { display: grid; min-width: 0; gap: var(--rb-s-2); }
  .with-trailing { grid-template-columns: minmax(0, 1fr) auto; }
  .trailing { align-self: end; }
  .caption { font: var(--rb-t-caption); color: var(--rb-ink-muted); }
  input, textarea, .measure {
    width: 100%; min-height: var(--rb-hit); padding: var(--rb-s-2) var(--rb-s-3);
    border: 1px solid var(--rb-control-line); border-radius: var(--rb-r-sm);
    background: var(--rb-surface); color: var(--rb-ink); font: var(--rb-t-lead);
    appearance: none;
  }
  .multiline { display: grid; min-width: 0; }
  textarea { field-sizing: content; resize: none; min-width: 0; }
  .measure { display: none; }
  @supports not (field-sizing: content) {
    .multiline > * { grid-area: 1 / 1; }
    .measure { display: block; min-width: 0; visibility: hidden; white-space: pre-wrap; overflow-wrap: anywhere; }
  }
  .mono { font-family: var(--rb-font-mono); }
  .search .entry { position: relative; }
  .search-icon { position: absolute; left: var(--rb-s-4); top: 50%; transform: translateY(-50%); display: flex; color: var(--rb-ink-muted); pointer-events: none; }
  .search input { min-width: 0; min-height: var(--rb-hit-pointer); border: 0; border-radius: var(--rb-r-pill); background: var(--rb-surface); padding-left: calc(2 * var(--rb-s-4) + var(--rb-s-3)); font: var(--rb-t-body); }
  @media (max-width: 760px) { .search input { min-height: var(--rb-hit); } }
  .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  input:focus-visible, textarea:focus-visible { outline: 2px solid var(--rb-focus); outline-offset: 0; }
  input:active, textarea:active { border-color: var(--rb-ink); }
  input:disabled, textarea:disabled { background: var(--rb-disabled); color: var(--rb-on-disabled); }
  .invalid input, .invalid textarea { border-color: var(--rb-stop); }
  .inline {
    align-items: center; padding-inline: var(--rb-s-3);
    border: 1px solid var(--rb-control-line); border-radius: var(--rb-r-nav); background: var(--rb-surface);
  }
  .inline .entry { gap: var(--rb-s-1); min-height: var(--rb-hit); padding-block: var(--rb-s-2); }
  .inline.with-trailing { padding-block: var(--rb-s-2); row-gap: var(--rb-s-1); }
  .inline.with-trailing .entry {
    grid-area: 1 / 1 / 3 / -1; grid-template-columns: subgrid; grid-template-rows: subgrid;
    align-items: center; min-height: 0; padding: 0;
  }
  .inline.with-trailing .caption { grid-column: 1 / -1; }
  .inline.with-trailing .trailing { grid-area: 2 / 2; align-self: center; display: flex; align-items: center; }
  .inline input, .inline textarea, .inline .measure {
    min-width: 0; min-height: calc(var(--rb-s-5) + var(--rb-s-1)); padding: 0;
    border: 0; border-radius: 0; background: transparent; font: var(--rb-t-body-strong);
  }
  .inline .mono { font-family: var(--rb-font-mono); }
  .inline :is(input, textarea):focus-visible { outline: none; }
  .inline:has(:is(input, textarea):focus-visible) { outline: 2px solid var(--rb-focus); }
  .invalid .inline { border-color: var(--rb-stop); }
  .inline:has(:is(input, textarea):disabled) { background: var(--rb-disabled); }
  .inline:has(:is(input, textarea):active) { border-color: var(--rb-ink); }
  .note { font: var(--rb-t-caption); color: var(--rb-ink-muted); }
  .note.error { color: var(--rb-stop); }
  @media (prefers-reduced-motion: reduce) { input, textarea { transition: none; } }
</style>
