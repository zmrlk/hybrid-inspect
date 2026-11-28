<script lang="ts">
  import type { Snippet } from 'svelte';

  let { src, alt, width, children }: {
    src: string; alt: string; width?: number | string; children?: Snippet;
  } = $props();
</script>

<div class="photo" style:width={typeof width === 'number' ? width + 'px' : width}>
  <img {src} {alt} />
  {@render children?.()}
</div>

<style>
  .photo { position: relative; width: 100%; max-width: 100%; min-width: 0; align-self: start; overflow: hidden; border-radius: var(--rb-r-md); background: var(--rb-surface-strong); }
  img { display: block; width: 100%; height: auto; object-fit: cover; }
</style>
