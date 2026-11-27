<script lang="ts">
  import { onDestroy, onMount } from 'svelte';

  let { oncapture, oncancel }: { oncapture: (photo: Blob) => void; oncancel: () => void } = $props();

  let video: HTMLVideoElement;
  let stream: MediaStream | null = null;
  let error = $state('');
  let ready = $state(false);

  onMount(async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      video.srcObject = stream;
      await video.play();
      ready = true;
    } catch (e) {
      const name = e instanceof DOMException ? e.name : '';
      error =
        name === 'NotAllowedError'
          ? 'Camera access was blocked. Allow it in the address bar, or choose a photo file instead.'
          : name === 'NotFoundError'
            ? 'No camera found on this device. Choose a photo file instead.'
            : 'The camera could not start. Choose a photo file instead.';
    }
  });

  onDestroy(() => stream?.getTracks().forEach((t) => t.stop()));

  function take() {
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d')!.drawImage(video, 0, 0);
    canvas.toBlob((blob) => blob && oncapture(blob), 'image/jpeg', 0.92);
  }
</script>

<div class="camera">
  {#if error}
    <p class="error" role="alert">{error}</p>
  {/if}
  <!-- svelte-ignore a11y_media_has_caption -->
  <video bind:this={video} playsinline muted hidden={!!error}></video>
  <div class="actions">
    <button class="btn primary" onclick={take} disabled={!ready}>Take photo</button>
    <button class="btn" onclick={oncancel}>Cancel</button>
  </div>
</div>

<style>
  .camera { display: grid; gap: 12px; }
  video { width: 100%; aspect-ratio: 4 / 3; object-fit: cover; border-radius: var(--r-card); background: var(--k-artBg); }
  .actions { display: flex; gap: 8px; }
  .error { padding: 12px 16px; border-radius: var(--r-sm); background: var(--k-dangerBg); color: var(--k-dangerText); }
</style>
