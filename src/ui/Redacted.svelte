<!--
  @component
  Ink bar for data that stays on the device. Always carries a label saying what it hides, so
  the bar is never decoration; `width` only suggests the length of the hidden value.
-->
<script lang="ts">
  let { label, width = 96 }: { label: string; width?: number } = $props();
</script>

<span class="redacted" role="img" aria-label="{label}, stays on this device" style:width="{width}px"></span>

<style>
  .redacted { display: inline-block; height: 12px; border-radius: 2px; background: var(--rb-redact); vertical-align: -1px; }
</style>
