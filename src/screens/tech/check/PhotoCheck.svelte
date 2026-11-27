<script lang="ts">
  import { onMount } from 'svelte';
  import type { ActiveCaseDraft, DevicePack } from '../../../domain';
  import { matchPack } from '../../../domain/packs/match';
  import type { Repository } from '../../../data/repository';
  import type { AiOrigin, LocalModelStatus, PhotoCheck, ServiceCard } from '../../../lib/contracts';
  import type { DraftStore } from '../../../lib/drafts/activeCaseDraft';
  import { downscale, localStatus, prepareLocalModel } from '../../../lib/ai/local';
  import { measurePhoto, measuredPhotoCheck, worstPhotoCheck } from '../../../lib/ai/photoQuality';
  import { Badge, Banner, Button, Card, ListRow } from '../../../ui';
  import CardEditor from './CardEditor.svelte';
  import { checkOriginal, packHint, qualityLabel } from './review';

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
  let nameplateNote = $state('');
  let saved = $state('');
  let editedByHand = $state(false);
  const quality = $derived(measured ? worstPhotoCheck(measured, draft?.review?.photoCheck ?? 'OK') : null);
  const match = $derived(matchPack(packs, { model: draft?.card.equipment ?? null, serialNumber: draft?.card.serialNumber ?? null }));
  const retake = $derived(Boolean(draft?.rawPhoto && quality !== 'OK'));
  const hasCard = $derived(Boolean(draft && Object.values(draft.card).some(Boolean)));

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
  <header>
    <h1>Check</h1>
    {#if draft}<p>Review the original photo and verify the device before masking.</p>{/if}
  </header>
  {#if error}<Banner kind="stop" title={error} />{/if}
  {#if loading}
    <p role="status">Opening the local draft…</p>
  {:else if !draft}
    <Banner kind="attention" title="No active draft">Open Capture to add a photo or service note.</Banner>
    <div><Button variant="primary" size="touch" href="#/tech/capture">Open Capture</Button></div>
  {:else}
    <div class="columns">
      <section class="original" aria-label="Original photo">
        {#if photoUrl}
          <figure>
            <img src={photoUrl} alt="Equipment captured during this visit" />
            <figcaption>Original · stored on this device</figcaption>
          </figure>
        {/if}
        {#if retake}
          <Banner kind="stop" title={quality ? qualityLabel[quality] : 'Photo could not be checked'}>Photo export is blocked. Retake the original before masking.</Banner>
          <Button variant="primary" size="touch" href="#/tech/capture">Retake photo</Button>
        {:else if !photoUrl}
          <Banner kind="attention" title="No photo in this draft">Add the original in Capture to check its quality.</Banner>
          <Button variant="primary" size="touch" href="#/tech/capture">Add photo</Button>
        {:else}
          {#if busy}<p role="status">{busy}</p>{/if}
          {#if !draft.review && model === 'unavailable'}
            <Banner kind="no-model" title="On-device model unavailable">You can save a manual card here. Sharing a photo requires a privacy check.</Banner>
          {/if}
          {#if !draft.review && model !== 'unavailable'}
            <Button variant="primary" size="touch" disabled={!!busy} onclick={runCheck}>{model === 'available' ? 'Check on this device' : 'Prepare local model and check'}</Button>
          {:else if draft.review}
            <Button variant="primary" size="touch" disabled={!!busy} href="#/tech/mask">Review masks</Button>
          {:else}
            <Button variant="primary" size="touch" disabled={!!busy} onclick={edit}>{hasCard ? 'Update service card' : 'Fill service card'}</Button>
          {/if}
        {/if}
      </section>

      <section class="results" aria-label="Check results">
        <div class="section-head">
          <h2>Service card</h2>
          {#if editedByHand}<Badge origin="manual" />{/if}
          <Button variant="link" size="touch" disabled={!!busy} onclick={edit}>Edit card</Button>
        </div>
        <Card padding="none" label="Device and service pack">
          <ListRow title={draft.card.equipment || 'Model missing'} meta={draft.card.serialNumber || 'Serial number missing'} />
          {#if match.status === 'matched'}
            <ListRow title="Matched service pack" meta={match.pack.manufacturer + ' · ' + match.model + ' · v' + match.pack.version} />
          {:else}
            <ListRow title="Service pack unconfirmed" meta={packHint[match.reason]} />
          {/if}
          {#if draft.card.symptom}<ListRow title="Symptom" meta={draft.card.symptom} />{/if}
          {#if draft.card.workDone}<ListRow title="Work done" meta={draft.card.workDone} />{/if}
          {#if draft.card.nextStep}<ListRow title="Next step" meta={draft.card.nextStep} />{/if}
          {#if draft.card.severity}<ListRow title="Severity" meta={draft.card.severity.toLowerCase()} />{/if}
        </Card>
        {#if draft.note}
          <details>
            <summary>Original service note</summary>
            <p>{draft.note}</p>
          </details>
        {/if}
        {#if saved}<p role="status">{saved}</p>{/if}
        <div class="section-head">
          <h2>Photo and privacy</h2>
          {#if origin}
            <Badge {origin} />
          {:else if draft.review}
            <Badge tone="neutral">Saved review</Badge>
          {/if}
        </div>
        <Card padding="none" label="Photo and privacy findings">
          <ListRow title={quality ? qualityLabel[quality] : 'Quality unknown'} meta={draft.review ? 'Original photo check' : 'Local pixel measurement only'} />
          {#if draft.review}
            <ListRow title={draft.review.privacy === 'PERSONAL_DATA' || draft.review.findings.length ? 'Possible personal data' : 'No personal data detected'} meta="Verify the original before sharing." />
            {#each draft.review.findings as finding}
              <ListRow title={finding.kind.replaceAll('_', ' ')} meta={finding.cell ? 'Photo · ' + finding.cell : 'Service note'} />
            {/each}
          {:else}
            <ListRow title="Privacy unchecked" meta="Inspect the photo and note for personal data." />
          {/if}
          {#if nameplateNote}<ListRow title="Nameplate read" meta={nameplateNote} />{/if}
        </Card>
        {#if draft.review && model !== 'unavailable' && !retake}
          <Button variant="secondary" size="touch" disabled={!!busy} onclick={runCheck}>Check again on this device</Button>
        {/if}
      </section>
    </div>
    <CardEditor card={draft.card} bind:open={editing} saving={!!busy} error={editorError} onsave={saveCard} />
  {/if}
</article>

<style>
  .check { display: grid; gap: var(--rb-s-5); color: var(--rb-ink); }
  header, .original, .results { display: grid; align-content: start; gap: var(--rb-s-3); min-width: 0; }
  h1 { font: var(--rb-t-display); }
  h2 { font: var(--rb-t-title); }
  p, figcaption { font: var(--rb-t-body); color: var(--rb-ink-muted); }
  .columns { display: grid; gap: var(--rb-s-5); align-items: start; }
  .section-head { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-2); }
  figure { display: grid; gap: var(--rb-s-2); margin: 0; }
  figure img { display: block; width: 100%; max-height: 42vh; object-fit: contain; background: var(--rb-surface); border-radius: var(--rb-r-md); }
  figcaption { font: var(--rb-t-caption); }
  summary { display: list-item; align-content: center; min-height: var(--rb-hit); font: var(--rb-t-body-strong); cursor: pointer; transition: color var(--rb-dur-fast) var(--rb-ease); }
  summary:focus-visible { outline: 2px solid var(--rb-focus); outline-offset: 2px; }
  summary:active { color: var(--rb-ink-muted); }
  details p { overflow-wrap: anywhere; white-space: pre-wrap; }
  @media (prefers-reduced-motion: reduce) { summary { transition: none; } }
  @media (min-width: 761px) { .columns { grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: var(--rb-s-7); } }
</style>
