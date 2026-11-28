<script lang="ts" module>
  export type CaptureMode = 'nameplate' | 'damage' | 'device';
</script>

<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import { Badge, Banner, Button, Card, Icon } from '../../../ui';

  let { photo, disabled, mode, plate, onphoto }: {
    photo: Blob | null; disabled: boolean; mode: CaptureMode; plate: string; onphoto: (photo: Blob) => void;
  } = $props();
  const guide: Record<CaptureMode, string> = {
    nameplate: 'Frame the nameplate', damage: 'Frame the damage', device: 'Frame the whole device',
  };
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
  <Card tone="dark" padding="none">
    <div class="frame">
      {#if stream}
        <video bind:this={video} muted playsinline onloadeddata={() => ready = true}></video>
      {:else if preview}
        <img src={preview} alt="Captured device" />
        {#if plate}<span class="plate"><Badge tone="solid"><Icon name="check" size={16} /> {plate}</Badge></span>{/if}
      {:else}
        <div class="guide"><Icon name="camera" size={24} /><p>{guide[mode]}</p></div>
      {/if}
    </div>
  </Card>
  <div class="controls photo-controls">
    {#if stream}
      <Button variant="primary" size="touch" block icon="camera" disabled={!ready || busy} onclick={takePhoto}>Take photo</Button>
      <Button variant="link" size="touch" disabled={busy} onclick={closeCamera}>Cancel</Button>
    {:else}
      <Button variant={photo ? 'link' : 'primary'} size="touch" block={!photo} icon="camera" disabled={disabled || busy || opening} onclick={openCamera}>{opening ? 'Opening camera…' : photo ? 'Retake photo' : 'Open camera'}</Button>
      <Button variant="link" size="touch" disabled={disabled || busy} onclick={() => input.click()}>Choose file</Button>
    {/if}
    <input bind:this={input} hidden type="file" accept="image/jpeg,image/png,image/webp" aria-label="Choose device photo" onchange={selectFile} />
  </div>
  {#if error}<div class="photo-controls"><Banner kind="attention" title={error} /></div>{/if}
</section>

<style>
  .photo { display: contents; }
  .frame { position: relative; display: grid; place-items: center; width: 100%; aspect-ratio: 16/10; }
  img, video { width: 100%; height: 100%; position: absolute; inset: 0; object-fit: cover; }
  .guide { display: grid; place-items: center; gap: var(--rb-s-3); padding: var(--rb-s-4); text-align: center; }
  .plate { position: absolute; left: var(--rb-s-2); bottom: var(--rb-s-2); max-width: calc(100% - var(--rb-s-4)); }
  .controls { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--rb-s-2); }
</style>
