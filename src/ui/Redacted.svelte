<!--
  @component
  Ink bar for data that stays on the device. Always carries a label saying what it hides, so
  the bar is never decoration; `width` only suggests the length of the hidden value.
-->
<script lang="ts">
  import { t } from '../lib/i18n/index.svelte';
  let { label, width = 96 }: { label: string; width?: number } = $props();
</script>

<span class="redacted" role="img" aria-label={t('ui.redacted.label', label)} style:width="{width}px"></span>

<style>
  .redacted { display: inline-block; height: 12px; border-radius: 2px; background: var(--rb-redact); vertical-align: -1px; }
</style>
