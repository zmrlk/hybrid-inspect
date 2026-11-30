<script lang="ts">
  import PhotoUploadCount from '../../../ui/PhotoUploadCount.svelte';
  import { formatDuration } from '../../../lib/components/aiSource';
  import { onMount } from 'svelte';
  import { useApp } from '../../../app/context.svelte';
  import { readCaseDocs, type CaseDocs } from '../docs/docs';
  import type { ActiveCaseDraft, DevicePack, FieldAction } from '../../../domain';
  import { matchPack } from '../../../domain/packs/match';
  import type { Repository } from '../../../data/repository';
  import type { AiOrigin, GridCell, LocalModelStatus, PhotoCheck, ServiceCard } from '../../../lib/contracts';
  import type { DraftStore } from '../../../lib/drafts/activeCaseDraft';
  import { downscale, localStatus, prepareLocalModel } from '../../../lib/ai/local';
  import { measurePhoto, measuredPhotoCheck, worstPhotoCheck } from '../../../lib/ai/photoQuality';
  import { cellToBox, suggestedMaskBox } from '../../../lib/redaction/geometry';
  import { Badge, Banner, Button, Card, CaseCard, CheckItem, ListRow, LockedSteps, MaskOverlay, Photo } from '../../../ui';
  import { caseHeader, type CaseHeader } from '../capture/caseHeader';
  import CardEditor from './CardEditor.svelte';
  import Identify from './Identify.svelte';
  import { updateDirectory } from '../customers/directory';
  import { fillDeviceSerial } from '../customers/devices';
  import { checkOriginal, findingLabel, packHint, qualityLabel, type CheckStep } from './review';
  import { strings as s } from './strings';
  import { locale } from '../../../lib/i18n/index.svelte';

  let { repository, store, caseId }: { repository: Repository; store: DraftStore; caseId: string | null } = $props();
  const app = useApp();
  let catalogue = $state.raw<CaseDocs | null | undefined>(undefined);
  let mounted = false;
  let draft = $state.raw<ActiveCaseDraft | null>(null);
  let packs = $state.raw<DevicePack[]>([]);
  let actions = $state.raw<FieldAction[]>([]);
  let errorCode = $state<string | null>(null);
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
  // Known only for the check run in this view; after a reload masks fall back to their full reach.
  let plateCell = $state<GridCell | null>(null);
  let header = $state.raw<CaseHeader | null>(null);
  let natural = $state({ width: 0, height: 0 });
  const readAreas = $derived(plateCell && natural.width ? [cellToBox(plateCell, natural)] : []);
  let nameplateNote = $state('');
  const stepNames: Record<CheckStep, string> = {
    get review() { return s.stepReview; }, get privacy() { return s.stepPrivacy; }, get nameplate() { return s.stepNameplate; },
  };
  // null: waiting; a start time: running; a duration: done.
  let steps = $state<Record<CheckStep, { started: number; ms: number | null } | null>>({ review: null, privacy: null, nameplate: null });
  const stepsDone = $derived(Object.values(steps).filter(step => step?.ms != null).length);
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
  const manualCard = $derived(editedByHand || draft?.review?.source === 'code_only' || (corrected && Boolean(draft?.card.equipment || draft?.card.serialNumber)));
  const plateMeta = $derived.by(() => {
    // A matched read says enough with its badge; the pack is named once it changes or is uncertain.
    const pack = match.status === 'matched' && !corrected ? '' : packText;
    return [pack, nameplateNote].filter(Boolean).join(' · ') || undefined;
  });
  const rawSize = $derived(draft?.rawPhoto ? (draft.rawPhoto.size / 1_000_000).toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' MB' : '');

  $effect(() => {
    const current = draft;
    if (current) void caseHeader(repository, current, 'Check').then(value => { if (mounted) header = value; });
  });

  $effect(() => {
    const approved = actions;
    catalogue = undefined;
    if (!draft?.card.equipment || !packs.length) return;
    let stale = false;
    readCaseDocs(app, undefined, approved).then(value => {
      if (!stale) catalogue = value;
    }, () => { if (!stale) catalogue = null; });
    return () => { stale = true; };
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
        const offPacks = repository.subscribe('devicePacks', {}, rows => { packs = rows; });
        const offActions = repository.subscribe('fieldActions', { status: 'approved' }, rows => { actions = rows; });
        unsubscribe = () => { offPacks(); offActions(); };
        if (!current.rawPhoto) return;
        photoUrl = URL.createObjectURL(current.rawPhoto);
        const bitmap = await createImageBitmap(current.rawPhoto);
        natural = { width: bitmap.width, height: bitmap.height };
        bitmap.close();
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
        error = s.openFailed;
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
      throw new Error(s.draftChanged);
    }
    const next = { ...previous, ...change, maskedExport: null, updatedAt: new Date().toISOString() };
    const result = await store.save(next);
    if (mounted) draft = next;
    return result;
  }

  async function runCheck() {
    const previous = draft;
    if (busy || !previous?.rawPhoto) return;
    busy = s.checkingOriginal;
    saved = error = '';
    try {
      if (model !== 'available') {
        busy = s.preparingModel;
        await prepareLocalModel(() => {});
        model = await localStatus();
      }
      if (!mounted) return;
      busy = s.checkingAll;
      steps = { review: null, privacy: null, nameplate: null };
      const result = await checkOriginal(previous, previous.rawPhoto, (step, done) => {
        const now = performance.now();
        steps[step] = done ? { started: steps[step]?.started ?? now, ms: now - (steps[step]?.started ?? now) } : { started: now, ms: null };
      });
      if (!mounted) return;
      await persist(previous, { review: result.review, card: result.card });
      origin = result.origin;
      runDetail = formatDuration(result.ms);
      plateCell = result.plateCell;
      nameplateNote = result.nameplateNote;
      errorCode = result.errorCode;
    } catch {
      error = s.checkFailed;
      model = await localStatus();
    } finally {
      busy = '';
    }
  }

  async function saveCard(card: ServiceCard, byHand = true, readOnDevice = false) {
    const previous = draft;
    if (busy || !previous) return;
    busy = s.savingCard;
    editorError = '';
    try {
      // Without an on-device model only the pixel measurement has looked at the photo; personal data is
      // assumed present, so the export later needs masks and the technician's confirmation. The review keeps
      // the card as it was before typing, so the typed values still count as entered by hand.
      let review = previous.review ?? (model === 'unavailable' && measured
        ? { photoCheck: measured, privacy: 'PERSONAL_DATA' as const, findings: [], card: previous.card, source: 'code_only' as const } : null);
      // A later nameplate read counts as read, not typed, so the card keeps the on-device badge.
      if (readOnDevice && review) review = { ...review, card: { ...review.card, equipment: card.equipment, serialNumber: card.serialNumber } };
      if (JSON.stringify(previous.card) !== JSON.stringify(card) || review !== previous.review) {
        const { approvalRevoked } = await persist(previous, { review, card });
        editedByHand ||= byHand;
        saved = approvalRevoked
          ? s.savedApprovalWithdrawn
          : s.savedOnDevice;
        const { deviceId } = previous;
        const serial = card.serialNumber?.trim();
        if (deviceId && serial && !previous.card.serialNumber) {
          await updateDirectory(app, directory => fillDeviceSerial(directory, deviceId, serial)).catch(() => { saved = s.deviceSerialNotSaved; });
        }
      }
      editing = false;
    } catch {
      editorError = s.editFailed;
    } finally {
      busy = '';
    }
  }

  function edit() { editorError = ''; editing = true; }
</script>

<article class="check" aria-label={s.checkTitle}>
  <div class="top">
    <Button variant="link" size="touch" icon="back" href="#/tech/capture">{s.backToCapture}</Button>
    {#if origin}
      <Badge {origin} detail={runDetail} />
    {:else if draft?.review?.source === 'on_device'}
      <Badge origin={draft.review.source} />
    {:else if draft?.review?.source === 'code_only' && !manualCard}
      <Badge origin="manual" />
    {:else if draft?.review}
      <Badge tone="neutral">{s.savedReview}</Badge>
    {/if}
  </div>
  {#if header}<CaseCard {...header} tone={retake ? 'attention' : 'success'} />{/if}
  {#if error}<Banner kind="stop" title={error} />{/if}
  {#if loading}
    {#if photoUrl}<Photo stage ratio="16/10" src={photoUrl} alt={s.photoAlt} />{/if}
    <Banner kind="info" title={s.openingDraft} />
  {:else if !draft}
    <Banner kind="attention" title={s.noDraft} />
    <Button variant="primary" size="touch" block href="#/tech/capture">{s.openCapture}</Button>
  {:else}
    <div class="body">
      {#if photoUrl}
        <Photo stage ratio="16/10" src={photoUrl} alt={s.photoAlt}>
          {#if natural.width}
            {#if draft.masks.length}
              {#each draft.masks as box}
                <MaskOverlay label={s.masked} {box} imageWidth={natural.width} imageHeight={natural.height} />
              {/each}
            {:else}
              {#each draft.review?.findings ?? [] as finding}
                {#if finding.cell}<MaskOverlay label={findingLabel[finding.kind]} box={suggestedMaskBox(finding.cell, natural, readAreas)} imageWidth={natural.width} imageHeight={natural.height} />{/if}
              {/each}
            {/if}
          {/if}
        </Photo>
      {/if}
      <div class="side">
        {#if retake}
          <Banner kind="stop" title={quality ? qualityLabel[quality] : s.photoUnchecked}>{s.exportBlocked}</Banner>
          <Button variant="primary" size="touch" block href="#/tech/capture">{s.retakePhoto}</Button>
        {:else if !photoUrl}
          <Banner kind="attention" title={s.noPhoto} />
        {:else if !draft.review && model === 'unavailable'}
          <Banner kind="no-model" title={s.manualMode} />
        {/if}
        {#if busy && !Object.values(steps).some(Boolean)}<Banner kind="info" title={busy} />{/if}
        {#if busy && Object.values(steps).some(Boolean)}
          <LockedSteps label={s.checkTitle} locked={false} progress={s.progress(stepsDone)}>
            {#each Object.keys(stepNames) as CheckStep[] as step, i (step)}
              <CheckItem label={stepNames[step]} number={i + 1} checked={steps[step]?.ms != null} disabled={steps[step]?.ms !== null}
                detail={steps[step]?.ms != null ? formatDuration(steps[step]!.ms!) : undefined} onchange={() => {}} />
            {/each}
          </LockedSteps>
        {/if}
        <Card padding="md" label={s.results}>
          {#if draft.review}
            {#each draft.review.findings as finding}
              <ListRow compact title={finding.cell ? s.findingInPhoto(findingLabel[finding.kind], finding.cell) : s.findingInVoice(findingLabel[finding.kind])}>
                {#snippet trailing()}<Badge tone={draft?.masks.length ? 'success' : 'attention'}>{draft?.masks.length ? s.masked : s.toMask}</Badge>{/snippet}
              </ListRow>
            {:else}
              <ListRow compact title={draft.review.privacy === 'CLEAN' ? s.noPersonalData : s.checkedWithoutModel} />
            {/each}
          {:else}
            <ListRow compact title={s.privacyUnchecked} />
          {/if}
          <ListRow compact title={(draft.card.equipment || s.modelMissing) + ' · ' + (draft.card.serialNumber || s.serialMissing)} meta={plateMeta} onclick={busy ? undefined : edit}>
            {#snippet trailing()}
              {#if manualCard}<Badge origin="manual" />
              {:else}<Badge tone={match.status === 'matched' ? 'success' : 'attention'}>{match.status === 'matched' ? s.read : s.checkSerial}</Badge>{/if}
            {/snippet}
          </ListRow>
          {#if draft.rawPhoto}
            {@const photo = draft.rawPhoto}
            <ListRow compact title={s.rawPhoto(rawSize)}>
              {#snippet below()}<PhotoUploadCount {photo} />{/snippet}
              {#snippet trailing()}<Badge tone="solid">{s.onPhone}</Badge>{/snippet}
            </ListRow>
          {/if}
        </Card>
        {#if !retake && photoUrl && (draft.review || model === 'unavailable')}
          <Identify card={draft.card} {packs} {catalogue} photo={draft.rawPhoto} {errorCode} {model} busy={!!busy}
            onsave={(card, read) => saveCard(card, false, read)} onedit={edit} />
        {/if}
        {#if saved}<Banner kind="info" title={saved} />{/if}
        {#if !retake}
        {#if !photoUrl}
          <Button variant="primary" size="touch" block href="#/tech/capture">{s.addPhoto}</Button>
        {:else if draft.review && draft.card.equipment?.trim() && draft.card.symptom?.trim()}
          <Button variant="primary" size="touch" block disabled={!!busy} href="#/tech/mask">{s.reviewLeaves}</Button>
        {:else if draft.review || model === 'unavailable'}
          <Button variant="primary" size="touch" block disabled={!!busy} onclick={edit}>{s.fillManually}</Button>
        {:else}
          <Button variant="primary" size="touch" block disabled={!!busy} onclick={runCheck}>{s.checkPhoto}</Button>
        {/if}
        {/if}
        <div class="links">
          {#if photoUrl && !retake}<Button variant="link" size="touch" href="#/tech/capture">{s.retakePhoto}</Button>{/if}
        </div>
      </div>
    </div>
    <CardEditor card={draft.card} bind:open={editing} saving={!!busy} error={editorError} onsave={saveCard} />
  {/if}
</article>

<style>
  .check, .body, .side { display: grid; gap: var(--rb-s-3); align-content: start; min-width: 0; }
  .check { max-width: 640px; margin-inline: auto; }
  .top { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-2); flex-wrap: wrap; }
  .links { display: flex; justify-content: center; flex-wrap: wrap; gap: var(--rb-s-2); }
  @media (min-width: 1024px) {
    .check { max-width: 1120px; }
    .body { grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: var(--rb-s-6); }
  }
</style>
