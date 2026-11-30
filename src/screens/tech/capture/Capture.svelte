<script lang="ts">
  import { strings as s } from './strings';
  import { t } from '../../../lib/i18n/index.svelte';
  import { onMount } from 'svelte';
  import type { ActiveCaseDraft } from '../../../domain';
  import type { Repository } from '../../../data/repository';
  import type { LocalModelStatus } from '../../../lib/contracts';
  import type { DraftStore } from '../../../lib/drafts/activeCaseDraft';
  import { localStatus } from '../../../lib/ai/local';
  import { Badge, Banner, Button, Card, CaseCard, Field, Icon, ListRow, SegmentedControl } from '../../../ui';
  import { caseHeader, type CaseHeader } from './caseHeader';
  import ChooseDevice from './ChooseDevice.svelte';
  import { openCaptureDraft, startDeviceCapture, type MaterialEdit } from './draft';
  import Photo, { type CaptureMode } from './Photo.svelte';
  import VoiceNote from './VoiceNote.svelte';
  import { isJury, juryFaultSample } from '../../start/jury';

  let { caseId, store, repo }: { caseId: string; store: DraftStore; repo: Repository } = $props();
  let draft = $state.raw<ActiveCaseDraft | null>(null);
  let header = $state.raw<CaseHeader | null>(null);
  let status = $state<'opening' | 'empty' | 'saving' | 'saved' | 'error'>('opening');
  let mode = $state<CaptureMode>('nameplate');
  let noteOpen = $state(false);
  let model = $state<LocalModelStatus | null>(null);
  let active = false;
  let editor: Awaited<ReturnType<typeof openCaptureDraft>>;
  let offline = $state(!navigator.onLine);
  const jury = isJury();
  let sampleFailed = $state(false);
  const modes: { value: CaptureMode; label: string }[] = $derived([
    { value: 'nameplate', label: s.plateMode }, { value: 'damage', label: s.damageMode }, { value: 'device', label: s.deviceMode },
  ]);
  const plate = $derived(draft?.card.equipment && draft.card.serialNumber ? draft.card.equipment + ' · ' + draft.card.serialNumber : '');

  async function open() {
    status = 'opening';
    try {
      editor = await openCaptureDraft(caseId, store);
      if (!active) return;
      draft = editor.draft;
      if (draft.deviceId && !draft.workOrderId && !draft.visitId) mode = 'damage';
      status = draft.rawPhoto || draft.note ? 'saved' : 'empty';
      header = await caseHeader(repo, draft, 'Capture');
    } catch { if (active) status = 'error'; }
  }

  onMount(() => {
    active = true;
    void open();
    void localStatus().then(value => { if (active) model = value; });
    return () => { active = false; };
  });

  async function save(change: MaterialEdit) {
    if (!draft) return;
    const next = { ...draft, ...change };
    draft = next;
    status = 'saving';
    try {
      await editor.save(change);
      if (active && draft === next) status = 'saved';
    } catch { if (active && draft === next) status = 'error'; }
  }

  async function useSample() {
    sampleFailed = false;
    try { await save(await juryFaultSample()); } catch { sampleFailed = true; }
  }

  function noteChanged(note: string) {
    if (draft && draft.note !== note) void save({ note });
  }
</script>

<svelte:window onoffline={() => offline = true} ononline={() => offline = false} />

<section class="capture" aria-label={t('case.step.capture')}>
  <div class="top">
    <Button variant="link" size="touch" icon="back" href="#/tech/today">{s.today}</Button>
    {#if jury}<Button variant="link" size="touch" href="#/">{t('app.start')}</Button>{/if}
    {#if model === 'unavailable'}
      <Badge tone="attention">{s.manualStatus}</Badge>
    {:else}
      <Badge tone="neutral"><Icon name="shield" size={16} /> {s.localStatus}</Badge>
    {/if}
  </div>
  {#if header}<CaseCard {...header} />{/if}
  {#if draft && !draft.deviceId && !draft.workOrderId && !draft.visitId && !draft.rawPhoto}
    <ChooseDevice onchoose={async device => { await startDeviceCapture(caseId, store, device); await open(); }} />
  {/if}
  {#if offline}<Banner kind="offline" title={s.offlineHint} />{/if}
  {#if jury && draft?.deviceId && !draft.rawPhoto}
    <Button size="touch" block icon="camera" onclick={useSample}>{s.useSample}</Button>
    {#if sampleFailed}<Banner kind="attention" title={s.sampleError} />{/if}
  {/if}
  <Photo photo={draft?.rawPhoto ?? null} disabled={!draft} {mode} {plate}
    onphoto={(rawPhoto) => { if (draft) void save({ rawPhoto }); }} />
  <SegmentedControl label={s.modeLabel} options={modes} bind:value={mode} />
  {#snippet saveState()}
    {#if status !== 'error'}
      <span role="status">
        <Badge tone={status === 'saved' ? 'success' : 'neutral'}>
          {status === 'saved' ? s.savedStatus : status === 'saving' ? s.savingStatus : status === 'opening' ? s.openingDraft : s.newDraft}
        </Badge>
      </span>
    {/if}
  {/snippet}
  <Card label={s.voiceNote} padding={noteOpen ? 'md' : 'none'}>
    <div class="note" spellcheck="false">
      {#if noteOpen}
        <ListRow compact title={s.voiceNote}>
          {#snippet leading()}<Icon name="mic" size={16} />{/snippet}
          {#snippet trailing()}{@render saveState()}{/snippet}
        </ListRow>
        <Field label={s.fieldNote} multiline value={draft?.note ?? ''} disabled={!draft}
          placeholder={s.noteHint}
          oninput={(e) => noteChanged((e.currentTarget as HTMLTextAreaElement).value)} />
        <div class="note-actions">
          {#if draft}<VoiceNote append={(text) => noteChanged([draft?.note, text].filter(Boolean).join(' '))} />{/if}
          <Button variant="link" size="touch" onclick={() => noteOpen = false}>{s.done}</Button>
        </div>
      {:else}
        <ListRow lines={2} title={draft?.note ? s.quotedNote(draft.note) : s.addNote} onclick={draft ? () => noteOpen = true : undefined}>
          {#snippet leading()}<Icon name="mic" size={16} />{/snippet}
          {#snippet below()}{@render saveState()}{/snippet}
        </ListRow>
      {/if}
      {#if status === 'error'}
        <Banner kind="stop" title={draft ? s.saveError : s.storageError}>
          {#snippet action()}<Button size="touch" onclick={() => draft ? save({}) : open()}>{s.retry}</Button>{/snippet}
        </Banner>
      {/if}
    </div>
  </Card>
  {#if draft?.rawPhoto}
    <div class="primary">
      <Button variant="primary" size="touch" block icon="camera" href="#/tech/check" disabled={status !== 'saved'}>
        {model === 'unavailable' ? s.manualCard : s.checkPhoto}
      </Button>
    </div>
  {/if}
</section>

<style>
  .capture { display: grid; gap: var(--rb-s-3); max-width: 640px; margin-inline: auto; }
  .top, .note-actions { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-2); flex-wrap: wrap; }
  .note { display: grid; gap: var(--rb-s-2); min-width: 0; }
  /* Photo controls sit under the primary action, as quiet links in thumb reach. */
  .primary { order: 1; }
  .capture :global(.photo-controls) { order: 2; }
</style>
