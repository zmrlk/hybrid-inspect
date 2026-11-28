<script lang="ts">
  import { onMount } from 'svelte';
  import type { ActiveCaseDraft } from '../../../domain';
  import type { Repository } from '../../../data/repository';
  import type { LocalModelStatus } from '../../../lib/contracts';
  import type { DraftStore } from '../../../lib/drafts/activeCaseDraft';
  import { localStatus } from '../../../lib/ai/local';
  import { Badge, Banner, Button, Card, CaseCard, Field, Icon, ListRow, SegmentedControl } from '../../../ui';
  import { caseHeader, type CaseHeader } from './caseHeader';
  import { openCaptureDraft, type MaterialEdit } from './draft';
  import Photo, { type CaptureMode } from './Photo.svelte';
  import VoiceNote from './VoiceNote.svelte';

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
  const modes: { value: CaptureMode; label: string }[] = [
    { value: 'nameplate', label: 'Nameplate' }, { value: 'damage', label: 'Damage' }, { value: 'device', label: 'Whole device' },
  ];
  const plate = $derived(draft?.card.equipment && draft.card.serialNumber ? draft.card.equipment + ' · ' + draft.card.serialNumber : '');

  async function open() {
    status = 'opening';
    try {
      editor = await openCaptureDraft(caseId, store);
      if (!active) return;
      draft = editor.draft;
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

  function noteChanged(note: string) {
    if (draft && draft.note !== note) void save({ note });
  }
</script>

<svelte:window onoffline={() => offline = true} ononline={() => offline = false} />

<section class="capture" aria-label="Capture">
  <div class="top">
    <Button variant="link" size="touch" icon="back" href="#/tech/today">Today</Button>
    {#if model === 'unavailable'}
      <Badge tone="attention">Manual mode · No local model</Badge>
    {:else}
      <Badge tone="neutral"><Icon name="shield" size={16} /> On phone · 0 B</Badge>
    {/if}
  </div>
  {#if header}<CaseCard {...header} />{/if}
  {#if offline}<Banner kind="offline" title="Offline. You can still capture and edit." />{/if}
  <Photo photo={draft?.rawPhoto ?? null} disabled={!draft} {mode} {plate}
    onphoto={(rawPhoto) => { if (draft) void save({ rawPhoto }); }} />
  <SegmentedControl label="Capture mode" options={modes} bind:value={mode} />
  {#snippet saveState()}
    {#if status !== 'error'}
      <span role="status">
        <Badge tone={status === 'saved' ? 'success' : 'neutral'}>
          {status === 'saved' ? 'Saved on this device' : status === 'saving' ? 'Saving…' : status === 'opening' ? 'Opening draft…' : 'New draft'}
        </Badge>
      </span>
    {/if}
  {/snippet}
  <Card label="Voice note" padding={noteOpen ? 'md' : 'none'}>
    <div class="note" spellcheck="false">
      {#if noteOpen}
        <ListRow compact title="Voice note">
          {#snippet leading()}<Icon name="mic" size={16} />{/snippet}
          {#snippet trailing()}{@render saveState()}{/snippet}
        </ListRow>
        <Field label="Field note" multiline value={draft?.note ?? ''} disabled={!draft}
          placeholder="What do you see or hear at the device?"
          oninput={(e) => noteChanged((e.currentTarget as HTMLTextAreaElement).value)} />
        <div class="note-actions">
          {#if draft}<VoiceNote append={(text) => noteChanged([draft?.note, text].filter(Boolean).join(' '))} />{/if}
          <Button variant="link" size="touch" onclick={() => noteOpen = false}>Done</Button>
        </div>
      {:else}
        <ListRow lines={2} title={draft?.note ? '“' + draft.note + '”' : 'Add a voice note'} onclick={draft ? () => noteOpen = true : undefined}>
          {#snippet leading()}<Icon name="mic" size={16} />{/snippet}
          {#snippet below()}{@render saveState()}{/snippet}
        </ListRow>
      {/if}
      {#if status === 'error'}
        <Banner kind="stop" title={draft ? 'Draft could not be saved on this device.' : 'Draft storage could not be opened.'}>
          {#snippet action()}<Button size="touch" onclick={() => draft ? save({}) : open()}>Retry</Button>{/snippet}
        </Banner>
      {/if}
    </div>
  </Card>
  {#if draft?.rawPhoto}
    <div class="primary">
      <Button variant="primary" size="touch" block icon="camera" href="#/tech/check" disabled={status !== 'saved'}>
        {model === 'unavailable' ? 'Fill card manually' : 'Check photo'}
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
