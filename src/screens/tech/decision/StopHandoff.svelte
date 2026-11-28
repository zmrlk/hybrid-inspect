<script lang="ts">
  import type { Repository } from '../../../data/repository';
  import type { SharedCase } from '../../../domain';
  import { Card, Badge } from '../../../ui';

  let { record, repository, connected }: { record: SharedCase; repository: Repository; connected: boolean } = $props();
  let thumbnail = $state('');
  let size = $state('');
  $effect(() => {
    thumbnail = '';
    size = '';
    const payload = record.payload;
    if (!payload.imageStored) return;
    let active = true;
    let url = '';
    // A newer approval can replace the image while the thumbnail is loading.
    repository.getCaseImage(record.id).then(image => {
      if (!active || !image || image.sha256 !== payload.imageSha256) return;
      url = URL.createObjectURL(new Blob([new Uint8Array(image.jpeg)], { type: 'image/jpeg' }));
      thumbnail = url;
      size = Math.ceil(image.jpeg.byteLength / 1000) + ' KB';
    }).catch(() => { /* The approved card and the review request work without the thumbnail. */ });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  });
  const status = $derived(record.decision?.warranty.status.replaceAll('_', ' ').toLowerCase());
  const caption = $derived([
    record.payload.imageStored ? (record.payload.maskCount ? 'Masked JPEG' : 'Approved JPEG') : '',
    size, record.payload.device.serialNumber ?? record.payload.card.serialNumber,
  ].filter(Boolean).join(' · '));
</script>

<Card label="Approved export">
  <div class="recipient"><strong>To: Service network</strong>
    {#if !connected}<Badge tone="attention">Offline</Badge>
    {:else if status}<Badge>{status.charAt(0).toUpperCase() + status.slice(1)}</Badge>{/if}
  </div>
  {#if caption}
    <div class="export">
      {#if thumbnail}<img src={thumbnail} alt="Approved export" />{/if}
      <span>{caption}</span>
    </div>
  {/if}
</Card>

<style>
  .recipient, .export { display: flex; align-items: center; gap: var(--rb-s-3); }
  .recipient { justify-content: space-between; }
  .export { margin-top: var(--rb-s-2); font: var(--rb-t-caption); color: var(--rb-ink-muted); }
  img { width: var(--rb-s-7); height: var(--rb-s-6); border-radius: var(--rb-r-sm); object-fit: cover; }
</style>
