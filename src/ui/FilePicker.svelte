<script lang="ts">
  import Button from './Button.svelte';

  let { accept, label, inputLabel = label, disabled = false, onpick }: {
    accept: string; label: string; inputLabel?: string; disabled?: boolean; onpick: (file: File) => void;
  } = $props();
  let input: HTMLInputElement;

  function pick() {
    const file = input.files?.[0];
    input.value = '';
    if (file) onpick(file);
  }
</script>

<Button variant="link" size="touch" {disabled} onclick={() => input.click()}>{label}</Button>
<input bind:this={input} type="file" hidden {accept} {disabled} aria-label={inputLabel} onchange={pick} />
