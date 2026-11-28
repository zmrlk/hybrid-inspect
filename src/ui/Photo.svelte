<script lang="ts">
  import type { Snippet } from 'svelte';

  let { src, alt, width, ratio, stage = false, children }: {
    src: string; alt: string; width?: number | string; ratio?: string; stage?: boolean; children?: Snippet;
  } = $props();
  let image: HTMLImageElement;
  let sourceRatio = $state(1);
</script>

<div class="photo" class:stage class:cropped={!!ratio} style:aspect-ratio={ratio} style:width={typeof width === 'number' ? width + 'px' : width}>
  <img {src} {alt} bind:this={image} onload={() => { sourceRatio = image.naturalWidth / image.naturalHeight; }} />
  {#if ratio && children}
    <!-- Masks use the full source coordinate system, including the part cropped from view. -->
    <div class="overlays" style:--source-ratio={sourceRatio}>{@render children()}</div>
  {:else}
    {@render children?.()}
  {/if}
</div>

<style>
  .photo { position: relative; width: 100%; max-width: 100%; min-width: 0; align-self: start; overflow: hidden; border-radius: var(--rb-r-md); background: var(--rb-surface-strong); }
  .stage { border-radius: var(--rb-r-xl); }
  .cropped { container-type: size; }
  .cropped img { height: 100%; object-position: center; }
  .overlays { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: max(100cqw, calc(100cqh * var(--source-ratio))); aspect-ratio: var(--source-ratio); pointer-events: none; }
  img { display: block; width: 100%; height: auto; object-fit: cover; }
</style>
