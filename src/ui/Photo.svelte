<script lang="ts">
  import type { Snippet } from 'svelte';

  let { src, alt, width, stage = false, fit, onload, onerror, children }: {
    src: string; alt: string; width?: number | string; stage?: boolean; fit?: 'contain'; onload?: (image: HTMLImageElement) => void; onerror?: () => void; children?: Snippet;
  } = $props();
</script>

{#if fit === 'contain'}
  <div class="contained">
    <div class="plane">
      <img {src} {alt} draggable="false" onload={event => onload?.(event.currentTarget as HTMLImageElement)} {onerror} />
      {@render children?.()}
    </div>
  </div>
{:else}
<div class="photo" class:stage style:width={typeof width === 'number' ? width + 'px' : width}>
  <img {src} {alt} onload={event => onload?.(event.currentTarget as HTMLImageElement)} {onerror} />
  {@render children?.()}
</div>
{/if}

<style>
  .photo { position: relative; width: 100%; max-width: 100%; min-width: 0; align-self: start; overflow: hidden; border-radius: var(--rb-r-md); background: var(--rb-surface-strong); }
  .contained { display: grid; place-items: center; background: var(--rb-surface); border-radius: var(--rb-r-md); overflow: clip; }
  .plane { position: relative; max-width: 100%; line-height: 0; }
  .contained img { max-width: 100%; max-height: 55vh; width: auto; }
  .stage { border-radius: var(--rb-r-xl); }
  img { display: block; width: 100%; height: auto; object-fit: cover; }
</style>
