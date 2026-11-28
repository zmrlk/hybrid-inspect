<script lang="ts">
  import type { MaskBox } from '../lib/contracts';

  // The parent fits the source image exactly. Conversion uses its original pixel dimensions.
  let { label, box, imageWidth, imageHeight }: {
    label: string; box: MaskBox; imageWidth: number; imageHeight: number;
  } = $props();
</script>

{#if imageWidth > 0 && imageHeight > 0 && box.width > 0 && box.height > 0}
  <span class="mask" style:left={box.x / imageWidth * 100 + '%'} style:top={box.y / imageHeight * 100 + '%'}
    style:width={box.width / imageWidth * 100 + '%'} style:height={box.height / imageHeight * 100 + '%'}>{label}</span>
{/if}

<style>
  .mask { position: absolute; display: grid; place-items: center; overflow: hidden; pointer-events: none; border-radius: var(--rb-r-sm); background: var(--rb-redact); color: var(--rb-on-redact); box-shadow: var(--rb-sh-float); font: var(--rb-t-caption); font-weight: 600; }
</style>
