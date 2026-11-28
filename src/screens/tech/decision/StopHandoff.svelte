<script lang="ts">
  import type { Repository } from '../../../data/repository';
  import type { SharedCase } from '../../../domain';
  import { SharedCase as pumpCases } from '../../../../contracts/examples/case-3-industrial-pump-stop.json';
  import { PROTOTYPE_CASE_CODES } from '../../../data/memory/seed/prototype';
  import { Card, Badge } from '../../../ui';

  let { record, repository, connected, manufacturer }: {
    record: SharedCase; repository: Repository; connected: boolean; manufacturer: string;
  } = $props();
  const pump = pumpCases[0];
  // The opening demo has a clean public preview and export metrics, but stores no JPEG.
  const demoPreview = $derived(record.id === PROTOTYPE_CASE_CODES.case_ip_0003
    && record.decision?.origin === 'demo_fixture' && record.payload.version.startsWith('prototype-v2-')
    && record.deviceId === pump.deviceId && record.payload.imageSha256 === pump.payload.imageSha256
    && !record.payload.imageStored);
  const recipient = $derived.by(() => {
    if (!manufacturer) return 'Service network';
    const model = record.payload.device.model;
    const equipment = record.payload.card.equipment?.trim() ?? '';
    const brand = model && equipment.endsWith(' ' + model) ? equipment.slice(0, -model.length).trimEnd() : '';
    return (brand && manufacturer.startsWith(brand + ' ') ? brand : manufacturer) + ' Warranty Desk';
  });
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
  const preview = $derived(thumbnail || (demoPreview ? '/demo/images/case-10.png' : ''));
  const caption = $derived([
    thumbnail ? (record.payload.maskCount ? 'Masked JPEG' : 'Approved JPEG') : demoPreview ? 'Approved export' : '',
    size || (demoPreview ? Math.round(record.privacyStats.bytesSent / 1000) + ' KB' : ''),
    record.payload.device.serialNumber ?? record.payload.card.serialNumber,
  ].filter(Boolean).join(' · '));
</script>

<Card label="Approved export">
  <div class="recipient"><strong>To: {recipient}</strong>
    {#if !connected}<Badge tone="attention">Offline</Badge>
    {:else if status}<Badge>{status.charAt(0).toUpperCase() + status.slice(1)}</Badge>{/if}
  </div>
  {#if caption}
    <div class="export">
      {#if preview}<img src={preview} alt="Approved export" />{/if}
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
