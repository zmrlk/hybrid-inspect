<!--
  @component
  Empty list or screen: one sentence, one action, and a real object (a device photo) instead
  of a stock icon when one is available.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';

  let { title, image, imageAlt = '', action }: { title: string; image?: string; imageAlt?: string; action?: Snippet } = $props();
</script>

<div class="empty">
  {#if image}<img src={image} alt={imageAlt} />{/if}
  <p>{title}</p>
  {#if action}{@render action()}{/if}
</div>

<style>
  .empty { font: var(--rb-t-body); display: grid; justify-items: center; gap: var(--rb-s-4); padding: var(--rb-s-6) var(--rb-s-4); text-align: center; }
  img { width: 160px; height: 120px; object-fit: cover; border-radius: var(--rb-r-md); }
  p { font: var(--rb-t-lead); color: var(--rb-ink-muted); max-width: 32ch; }
</style>
