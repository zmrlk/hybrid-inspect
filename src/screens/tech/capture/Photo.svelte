<script lang="ts" module>
  export type CaptureMode = 'nameplate' | 'damage' | 'device';
</script>

<script lang="ts">
  import { strings as s } from './strings';
  import { onDestroy, tick } from 'svelte';
  import PhotoUploadCount from '../../../ui/PhotoUploadCount.svelte';
  import { Badge, Banner, Button, Card, FilePicker, Icon, Photo, Text } from '../../../ui';

  let { photo, disabled, mode, plate, onphoto }: {
    photo: Blob | null; disabled: boolean; mode: CaptureMode; plate: string; onphoto: (photo: Blob) => void;
  } = $props();
  const guide: Record<CaptureMode, string> = $derived({
    nameplate: s.plateGuide, damage: s.damageGuide, device: s.deviceGuide,
  });
  let video = $state<HTMLVideoElement>();
  let stream = $state.raw<MediaStream | null>(null);
  let preview = $state('');
  let busy = $state(false);
  let ready = $state(false);
  let opening = $state(false);
  let cameraAttempt = 0;
  let error = $state<'' | 'cameraError' | 'captureError' | 'fileError'>('');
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
      error = 'cameraError';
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
      error = 'captureError';
    } finally { busy = false; }
  }

  async function selectFile(file: File) {
    closeCamera();
    error = '';
    busy = true;
    try {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error();
      const bitmap = await createImageBitmap(file);
      bitmap.close();
      if (active) onphoto(file.slice(0, file.size, file.type));
    } catch {
      error = 'fileError';
    } finally { busy = false; }
  }
</script>

<section class="photo" aria-label={s.photoLabel}>
  {#if preview && !stream}
    <div class="shot">
      <Photo stage ratio="16/10" src={preview} alt={s.photoAlt} />
      {#if plate}<span class="plate"><Badge tone="solid"><Icon name="check" size={16} /> {plate}</Badge></span>{/if}
    </div>
    {#if photo}<PhotoUploadCount {photo} />{/if}
  {:else}
    <Card tone="dark" padding="none">
      <div class="frame">
        {#if stream}
          <video bind:this={video} muted playsinline onloadeddata={() => ready = true}></video>
        {:else}
          <div class="guide"><Icon name="camera" size={24} /><Text as="p" variant="body">{guide[mode]}</Text></div>
        {/if}
      </div>
    </Card>
  {/if}
  <div class="controls photo-controls">
    {#if stream}
      <Button variant="primary" size="touch" block icon="camera" disabled={!ready || busy} onclick={takePhoto}>{s.takePhoto}</Button>
      <Button variant="link" size="touch" disabled={busy} onclick={closeCamera}>{s.cancel}</Button>
    {:else}
      <Button variant={photo ? 'link' : 'primary'} size="touch" block={!photo} icon="camera" disabled={disabled || busy || opening} onclick={openCamera}>{opening ? s.openingCamera : photo ? s.retakePhoto : s.openCamera}</Button>
    {/if}
    {#if !stream}
      <FilePicker label={s.chooseFile} inputLabel={s.choosePhoto} accept="image/jpeg,image/png,image/webp" disabled={disabled || busy} onpick={selectFile} />
    {/if}
  </div>
  {#if error}<div class="photo-controls"><Banner kind="attention" title={s[error]} /></div>{/if}
</section>

<style>
  .photo { display: contents; }
  .frame { position: relative; display: grid; place-items: center; width: 100%; aspect-ratio: 16/10; }
  video { width: 100%; height: 100%; position: absolute; inset: 0; object-fit: cover; }
  .shot { position: relative; min-width: 0; }
  .guide { display: grid; place-items: center; gap: var(--rb-s-3); padding: var(--rb-s-4); text-align: center; }
  .plate { position: absolute; left: var(--rb-s-2); bottom: var(--rb-s-2); max-width: calc(100% - var(--rb-s-4)); }
  .controls { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--rb-s-2); }
</style>
