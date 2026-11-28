<script lang="ts">
  import { onMount } from 'svelte';
  import type { ActiveCaseDraft, DevicePack } from '../../../domain';
  import { matchPack } from '../../../domain/packs/match';
  import type { Repository } from '../../../data/repository';
  import type { AiOrigin, LocalModelStatus, PhotoCheck, ServiceCard } from '../../../lib/contracts';
  import type { DraftStore } from '../../../lib/drafts/activeCaseDraft';
  import { downscale, localStatus, prepareLocalModel } from '../../../lib/ai/local';
  import { measurePhoto, measuredPhotoCheck, worstPhotoCheck } from '../../../lib/ai/photoQuality';
  import { suggestedMaskBox } from '../../../lib/redaction/geometry';
  import { Badge, Banner, Button, Card, CaseCard, ListRow, MaskOverlay } from '../../../ui';
  import { caseHeader, type CaseHeader } from '../capture/caseHeader';
  import CardEditor from './CardEditor.svelte';
  import { coverRect } from './cover';
  import { checkOriginal, findingLabel, packHint, qualityLabel } from './review';

  let { repository, store, caseId }: { repository: Repository; store: DraftStore; caseId: string | null } = $props();
  let mounted = false;
  let draft = $state.raw<ActiveCaseDraft | null>(null);
  let packs = $state.raw<DevicePack[]>([]);
  let loading = $state(true);
  let busy = $state('');
  let error = $state('');
  let editorError = $state('');
  let editing = $state(false);
  let photoUrl = $state('');
  let measured = $state<PhotoCheck | null>(null);
  let model = $state<LocalModelStatus>('unavailable');
  let origin = $state<AiOrigin | null>(null);
  let runDetail = $state('');
  let header = $state.raw<CaseHeader | null>(null);
  let natural = $state({ width: 0, height: 0 });
  let frameWidth = $state(0);
  let frameHeight = $state(0);
  const layer = $derived(natural.width && frameWidth ? coverRect(natural, { width: frameWidth, height: frameHeight }) : null);
  let nameplateNote = $state('');
  let saved = $state('');
  let editedByHand = $state(false);
  const quality = $derived(measured ? worstPhotoCheck(measured, draft?.review?.photoCheck ?? 'OK') : null);
  const match = $derived(matchPack(packs, { model: draft?.card.equipment ?? null, serialNumber: draft?.card.serialNumber ?? null }));
  const retake = $derived(Boolean(draft?.rawPhoto && quality !== 'OK'));
  const packText = $derived(match.status === 'matched'
    ? match.pack.manufacturer + ' · ' + match.model + ' · v' + match.pack.version
    : packHint[match.reason]);
  const corrected = $derived(Boolean(draft && (!draft.review
    || draft.card.equipment !== draft.review.card.equipment || draft.card.serialNumber !== draft.review.card.serialNumber)));
  const manualCard = $derived(editedByHand || (corrected && Boolean(draft?.card.equipment || draft?.card.serialNumber)));
  const plateMeta = $derived.by(() => {
    // A matched read says enough with its badge; the pack is named once it changes or is uncertain.
    const pack = match.status === 'matched' && !corrected ? '' : packText;
    return [pack, nameplateNote].filter(Boolean).join(' · ') || undefined;
  });
  const rawSize = $derived(draft?.rawPhoto ? (draft.rawPhoto.size / 1_000_000).toFixed(2) + ' MB' : '');

  $effect(() => {
    const current = draft;
    if (current) void caseHeader(repository, current, 'Check').then(value => { if (mounted) header = value; });
  });

  onMount(() => {
    mounted = true;
    let unsubscribe: (() => void) | undefined;
    async function load() {
      try {
        if (!caseId) return;
        const current = await store.load(caseId);
        if (!mounted || !current) return;
        draft = current;
        unsubscribe = repository.subscribe('devicePacks', {}, rows => { packs = rows; });
        if (!current.rawPhoto) return;
        photoUrl = URL.createObjectURL(current.rawPhoto);
        const small = await downscale(current.rawPhoto);
        measured = measuredPhotoCheck(await measurePhoto(small));
        // A stored review may predate the original-pixel check used by the export gate.
        if (current.review) {
          const photoCheck = worstPhotoCheck(current.review.photoCheck, measured);
          if (photoCheck !== current.review.photoCheck) {
            await persist(current, { review: { ...current.review, photoCheck }, card: current.card });
          }
        }
        model = await localStatus();
        // Downloading needs a user gesture; a ready model checks the photo on arrival.
        if (!current.review && model === 'available' && measured === 'OK') void runCheck();
      } catch {
        error = 'Could not open the saved photo or draft. Return to Capture to try again.';
      } finally {
        loading = false;
      }
    }
    void load();
    return () => {
      mounted = false;
      unsubscribe?.();
      if (photoUrl) URL.revokeObjectURL(photoUrl);
    };
  });

  async function persist(previous: ActiveCaseDraft, change: Pick<ActiveCaseDraft, 'card' | 'review'>) {
    const latest = await store.load(previous.id);
    if (!mounted || latest?.updatedAt !== previous.updatedAt) {
      throw new Error('The draft changed. Reopen Check before saving.');
    }
    const next = { ...previous, ...change, maskedExport: null, updatedAt: new Date().toISOString() };
    const result = await store.save(next);
    if (mounted) draft = next;
    return result;
  }

  async function runCheck() {
    const previous = draft;
    if (busy || !previous?.rawPhoto) return;
    busy = 'Checking the original on this device…';
    saved = error = '';
    try {
      if (model !== 'available') {
        busy = 'Preparing the on-device model…';
        await prepareLocalModel(() => {});
        model = await localStatus();
      }
      if (!mounted) return;
      busy = 'Checking photo, privacy and nameplate…';
      const result = await checkOriginal(previous, previous.rawPhoto);
      if (!mounted) return;
      await persist(previous, { review: result.review, card: result.card });
      origin = result.origin;
      runDetail = (result.ms / 1000).toFixed(1) + ' s · ' + result.bytesSent + ' B';
      nameplateNote = result.nameplateNote;
    } catch {
      error = 'The local check could not be completed or saved. Retry or edit the card by hand.';
      model = await localStatus();
    } finally {
      busy = '';
    }
  }

  async function saveCard(card: ServiceCard) {
    const previous = draft;
    if (busy || !previous) return;
    busy = 'Saving card…';
    editorError = '';
    try {
      if (JSON.stringify(previous.card) !== JSON.stringify(card)) {
        const { approvalRevoked } = await persist(previous, { review: previous.review, card });
        editedByHand = true;
        saved = approvalRevoked
          ? 'Card saved on this device. Previous approval withdrawn.'
          : 'Card saved on this device.';
      }
      editing = false;
    } catch {
      editorError = 'Could not save these changes. Reopen Check if this draft was edited elsewhere.';
    } finally {
      busy = '';
    }
  }

  function edit() { editorError = ''; editing = true; }
</script>

<article class="check">
  <div class="top">
    <Button variant="link" size="touch" icon="back" href="#/tech/capture">Capture</Button>
    {#if origin}
      <Badge {origin} detail={runDetail} />
    {:else if draft?.review}
      <Badge tone="neutral">Saved review</Badge>
    {/if}
  </div>
  {#if header}<CaseCard {...header} tone={retake ? 'attention' : 'success'} />{/if}
  {#if error}<Banner kind="stop" title={error} />{/if}
  {#if loading}
    <p role="status">Opening the local draft…</p>
  {:else if !draft}
    <Banner kind="attention" title="No active draft" />
    <Button variant="primary" size="touch" block href="#/tech/capture">Open Capture</Button>
  {:else}
    <div class="body">
      {#if photoUrl}
        <figure bind:clientWidth={frameWidth} bind:clientHeight={frameHeight}>
          <img src={photoUrl} alt="Equipment captured during this visit" onload={(e) => { const img = e.currentTarget as HTMLImageElement; natural = { width: img.naturalWidth, height: img.naturalHeight }; }} />
          {#if layer}
            <span class="masks" style:left="{layer.x}px" style:top="{layer.y}px" style:width="{layer.width}px" style:height="{layer.height}px">
              {#if draft.masks.length}
                {#each draft.masks as box}
                  <MaskOverlay label="Masked" {box} imageWidth={natural.width} imageHeight={natural.height} />
                {/each}
              {:else}
                {#each draft.review?.findings ?? [] as finding}
                  {#if finding.cell}<MaskOverlay label={findingLabel[finding.kind]} box={suggestedMaskBox(finding.cell, natural)} imageWidth={natural.width} imageHeight={natural.height} />{/if}
                {/each}
              {/if}
            </span>
          {/if}
        </figure>
      {/if}
      <div class="side">
        {#if retake}
          <Banner kind="stop" title={quality ? qualityLabel[quality] : 'Photo could not be checked'}>Photo export is blocked.</Banner>
        {:else if !photoUrl}
          <Banner kind="attention" title="No photo in this draft" />
        {:else if !draft.review && model === 'unavailable'}
          <Banner kind="no-model" title="Manual mode · No local model" />
        {/if}
        {#if busy}<p role="status">{busy}</p>{/if}
        <Card padding="md" label="Check results">
          {#if draft.review}
            {#each draft.review.findings as finding}
              <ListRow compact title={finding.cell ? findingLabel[finding.kind] + ' · photo ' + finding.cell : 'Voice: ' + findingLabel[finding.kind]}>
                {#snippet trailing()}<Badge tone={draft?.masks.length ? 'success' : 'attention'}>{draft?.masks.length ? 'Masked' : 'To mask'}</Badge>{/snippet}
              </ListRow>
            {:else}
              <ListRow compact title="No personal data detected" />
            {/each}
          {:else}
            <ListRow compact title="Privacy unchecked" />
          {/if}
          <ListRow compact title={(draft.card.equipment || 'Model missing') + ' · ' + (draft.card.serialNumber || 'Serial number missing')} meta={plateMeta}>
            {#snippet trailing()}
              {#if manualCard}<Badge origin="manual" />
              {:else}<Badge tone={match.status === 'matched' ? 'success' : 'attention'}>{match.status === 'matched' ? 'Read' : 'Check S/N'}</Badge>{/if}
            {/snippet}
          </ListRow>
          {#if rawSize}
            <ListRow compact title={'Raw photo (' + rawSize + ')'}>
              {#snippet trailing()}<Badge tone="solid">On phone</Badge>{/snippet}
            </ListRow>
          {/if}
        </Card>
        {#if saved}<p role="status">{saved}</p>{/if}
        {#if retake || !photoUrl}
          <Button variant="primary" size="touch" block href="#/tech/capture">{retake ? 'Retake photo' : 'Add photo'}</Button>
        {:else if draft.review}
          <Button variant="primary" size="touch" block disabled={!!busy} href="#/tech/mask">Review what leaves →</Button>
        {:else if model === 'unavailable'}
          <Button variant="primary" size="touch" block disabled={!!busy} onclick={edit}>Fill card manually</Button>
        {:else}
          <Button variant="primary" size="touch" block disabled={!!busy} onclick={runCheck}>Check photo</Button>
        {/if}
        <div class="links">
          {#if photoUrl && !retake}<Button variant="link" size="touch" href="#/tech/capture">Retake photo</Button>{/if}
          <Button variant="link" size="touch" disabled={!!busy} onclick={edit}>Edit card</Button>
        </div>
      </div>
    </div>
    <CardEditor card={draft.card} bind:open={editing} saving={!!busy} error={editorError} onsave={saveCard} />
  {/if}
</article>

<style>
  .check, .body, .side { display: grid; gap: var(--rb-s-3); align-content: start; min-width: 0; }
  .check { max-width: 640px; margin-inline: auto; color: var(--rb-ink); }
  .top { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-2); flex-wrap: wrap; }
  .links { display: flex; justify-content: center; flex-wrap: wrap; gap: var(--rb-s-2); }
  p { font: var(--rb-t-body); color: var(--rb-ink-muted); }
  figure { position: relative; margin: 0; overflow: hidden; aspect-ratio: 4 / 3; border-radius: var(--rb-r-xl); background: var(--rb-card-dark); }
  img { display: block; width: 100%; height: 100%; object-fit: cover; }
  .masks { position: absolute; }
  @media (max-width: 760px) { figure { aspect-ratio: auto; height: 212px; } }
  @media (min-width: 1024px) {
    .check { max-width: 1120px; }
    .body { grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: var(--rb-s-6); }
  }
</style>
