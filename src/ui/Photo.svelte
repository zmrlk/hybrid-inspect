<script lang="ts">
  import type { Snippet } from 'svelte';

  let { src, alt, width, stage = false, ratio, fit, onload, onerror, children }: {
    src: string; alt: string; width?: number | string; stage?: boolean; ratio?: string; fit?: 'contain'; onload?: (image: HTMLImageElement) => void; onerror?: () => void; children?: Snippet;
  } = $props();
  let sourceRatio = $state(1);

  function loaded(event: Event) {
    const image = event.currentTarget as HTMLImageElement;
    sourceRatio = image.naturalWidth / image.naturalHeight;
    onload?.(image);
  }
</script>

{#if fit === 'contain'}
  <div class="contained">
    <div class="plane">
      <img {src} {alt} draggable="false" onload={loaded} {onerror} />
      {@render children?.()}
    </div>
  </div>
{:else}
  <div class="photo" class:stage class:cropped={!!ratio} style:aspect-ratio={ratio} style:width={typeof width === 'number' ? width + 'px' : width}>
    <img {src} {alt} onload={loaded} {onerror} />
    {#if ratio && children}
      <!-- Masks use the full source coordinate system, including the part cropped from view. -->
      <div class="overlays" style:--source-ratio={sourceRatio}>{@render children()}</div>
    {:else}
      {@render children?.()}
    {/if}
  </div>
{/if}

<style>
  .photo { position: relative; width: 100%; max-width: 100%; min-width: 0; align-self: start; overflow: hidden; border-radius: var(--rb-r-md); background: var(--rb-surface-strong); }
  .contained { display: grid; place-items: center; background: var(--rb-surface); border-radius: var(--rb-r-md); overflow: clip; }
  .plane { position: relative; max-width: 100%; line-height: 0; }
  .contained img { max-width: 100%; max-height: 55vh; width: auto; }
  .stage { border-radius: var(--rb-r-xl); }
  .cropped { container-type: size; }
  .cropped img { height: 100%; object-position: center; }
  .overlays { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: max(100cqw, calc(100cqh * var(--source-ratio))); aspect-ratio: var(--source-ratio); pointer-events: none; }
  img { display: block; width: 100%; height: auto; object-fit: cover; }
</style>
