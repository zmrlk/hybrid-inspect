<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import { Banner, Button, Icon } from '../../../ui';

  let { photo, disabled, onphoto }: { photo: Blob | null; disabled: boolean; onphoto: (photo: Blob) => void } = $props();
  let input: HTMLInputElement;
  let video = $state<HTMLVideoElement>();
  let stream = $state.raw<MediaStream | null>(null);
  let preview = $state('');
  let busy = $state(false);
  let ready = $state(false);
  let opening = $state(false);
  let cameraAttempt = 0;
  let error = $state('');
  let active = true;

  $effect(() => {
    const url = photo ? URL.createObjectURL(photo) : '';
    preview = url;
    return () => { if (url) URL.revokeObjectURL(url); };
  });

  function closeCamera() {
    cameraAttempt++;
    opening = false;
    stream?.getTracks().forEach(track => track.stop());
    stream = null;
    ready = false;
  }

  onDestroy(() => { active = false; closeCamera(); });

  async function openCamera() {
    error = '';
    const attempt = ++cameraAttempt;
    opening = true;
    try {
      const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      if (attempt !== cameraAttempt) {
        media.getTracks().forEach(track => track.stop());
        return;
      }
      stream = media;
      await tick();
      if (attempt !== cameraAttempt || !video) return;
      video.srcObject = media;
      await video.play();
    } catch {
      if (attempt !== cameraAttempt) return;
      closeCamera();
      error = 'Camera unavailable. Choose a photo from this device.';
    } finally { if (attempt === cameraAttempt) opening = false; }
  }

  async function takePhoto() {
    if (!video) return;
    busy = true;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const context = canvas.getContext('2d');
      if (!context) throw new Error();
      context.drawImage(video, 0, 0);
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.92));
      if (!blob) throw new Error();
      if (active) onphoto(blob);
      closeCamera();
    } catch {
      error = 'Photo could not be captured. Try again or choose a file.';
    } finally { busy = false; }
  }

  async function selectFile() {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    closeCamera();
    error = '';
    busy = true;
    try {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error();
      const bitmap = await createImageBitmap(file);
      bitmap.close();
      if (active) onphoto(file.slice(0, file.size, file.type));
    } catch {
      error = 'This file could not be opened. Choose a JPEG, PNG or WebP photo.';
    } finally { busy = false; }
  }
</script>

<section class="photo" aria-label="Device photo">
  <div class="frame">
    {#if stream}
      <video bind:this={video} muted playsinline onloadeddata={() => ready = true}></video>
    {:else if preview}
      <img src={preview} alt="Captured device" />
    {:else}
      <div class="guide"><Icon name="camera" size={28} /><p>Frame the device or its nameplate</p></div>
    {/if}
  </div>
  <div class="controls">
    {#if stream}
      <Button variant="primary" size="touch" icon="camera" disabled={!ready || busy} onclick={takePhoto}>Take photo</Button>
      <Button size="touch" disabled={busy} onclick={closeCamera}>Cancel</Button>
    {:else}
      <Button variant={photo ? 'secondary' : 'primary'} size="touch" icon="camera" disabled={disabled || busy || opening} onclick={openCamera}>{opening ? 'Opening camera…' : photo ? 'Retake photo' : 'Open camera'}</Button>
      <Button size="touch" disabled={disabled || busy} onclick={() => input.click()}>Choose file</Button>
    {/if}
    <input bind:this={input} hidden type="file" accept="image/jpeg,image/png,image/webp" aria-label="Choose device photo" onchange={selectFile} />
  </div>
  {#if error}<Banner kind="attention" title={error} />{/if}
</section>

<style>
  .photo { min-width: 0; display: grid; gap: var(--rb-s-3); align-content: start; }
  .frame { position: relative; display: grid; place-items: center; width: 100%; aspect-ratio: 16/9; overflow: hidden; border-radius: var(--rb-r-md); background: var(--rb-card-dark); color: var(--rb-on-dark); }
  img, video { width: 100%; height: 100%; position: absolute; inset: 0; object-fit: contain; }
  .guide { display: grid; place-items: center; align-content: center; gap: var(--rb-s-3); text-align: center; padding: var(--rb-s-4); font: var(--rb-t-body-strong); }
  .guide::before, .guide::after { content: ''; position: absolute; width: var(--rb-s-5); height: var(--rb-s-5); border: 0 solid var(--rb-line-dark); }
  .guide::before { top: 16%; left: 12%; border-width: 2px 0 0 2px; }
  .guide::after { bottom: 16%; right: 12%; border-width: 0 2px 2px 0; }
  .controls { display: flex; flex-wrap: wrap; gap: var(--rb-s-2); }
</style>
