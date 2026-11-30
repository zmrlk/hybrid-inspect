<script lang="ts">
  import { downscale } from '../lib/ai/local';
  import { blobToPart } from '../lib/ai/onDevice';
  import { observePhotoRequests } from '../lib/ai/photoRequests';
  import { photoUploadLabel } from '../lib/components/aiSource';
  import Text from './Text.svelte';

  let { photo }: { photo: Blob } = $props();
  let bytes = $state<number | null>(0);

  $effect(() => {
    const current = photo;
    let active = true;
    let encoded: Promise<string> | undefined;
    bytes = 0;
    const stop = observePhotoRequests((images, size) => {
      // Local preview needs no extra image processing. Encode only if an image request occurs.
      encoded ??= downscale(current).then(blobToPart).then(part => part.inlineData.data);
      void encoded.then(data => {
        if (active && images.includes(data) && bytes !== null) bytes += size;
      }, () => { if (active) bytes = null; });
    });
    return () => { active = false; stop(); };
  });
</script>

<Text variant="caption" tone="muted">{photoUploadLabel(bytes)}</Text>
