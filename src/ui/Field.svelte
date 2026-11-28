<!--
  @component
  Labelled text input or textarea with hint and error. The label is always visible; the error
  replaces the hint and is announced. No native select or date input: pick lists are separate
  components.
-->
<script lang="ts">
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
    /** Pill search box; the label stays for assistive technology only. */
    search?: boolean;
    oninput?: (event: Event) => void;
  };

  let { label, value = $bindable(''), hint, error, type = 'text', multiline = false, placeholder, disabled = false, mono = false, search = false, oninput }: Props = $props();
  const id = $props.id();
</script>

<div class="rb-field" class:invalid={Boolean(error)} class:search>
  <label for={id} class:visually-hidden={search}>{label}</label>
  {#if multiline}
    <textarea {id} bind:value {placeholder} {disabled} class:mono rows="3" aria-invalid={Boolean(error)} aria-describedby={hint || error ? `${id}-note` : undefined} {oninput}></textarea>
  {:else}
    <input {id} {type} bind:value {placeholder} {disabled} class:mono aria-invalid={Boolean(error)} aria-describedby={hint || error ? `${id}-note` : undefined} {oninput} />
  {/if}
  {#if error}
    <span class="note error" id="{id}-note" role="alert">{error}</span>
  {:else if hint}
    <span class="note" id="{id}-note">{hint}</span>
  {/if}
</div>

<style>
  .rb-field { font: var(--rb-t-body); display: grid; gap: var(--rb-s-2); min-width: 0; }
  label { font: var(--rb-t-caption); color: var(--rb-ink-muted); }
  input, textarea {
    width: 100%; min-height: var(--rb-hit); padding: var(--rb-s-2) var(--rb-s-3);
    border: 1px solid var(--rb-line); border-radius: var(--rb-r-sm);
    background: var(--rb-surface); color: var(--rb-ink); font: var(--rb-t-lead);
    appearance: none;
  }
  textarea { resize: vertical; }
  .mono { font-family: var(--rb-font-mono); }
  .search input { border: 0; border-radius: var(--rb-r-pill); background: var(--rb-surface); padding-left: var(--rb-s-5); }
  .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  input:focus-visible, textarea:focus-visible { outline: 2px solid var(--rb-focus); outline-offset: 0; }
  input:active, textarea:active { border-color: var(--rb-ink); }
  input:disabled, textarea:disabled { background: var(--rb-disabled); color: var(--rb-on-disabled); }
  .invalid input, .invalid textarea { border-color: var(--rb-stop); }
  .note { font: var(--rb-t-caption); color: var(--rb-ink-muted); }
  .note.error { color: var(--rb-stop); }
  @media (prefers-reduced-motion: reduce) { input, textarea { transition: none; } }
</style>
