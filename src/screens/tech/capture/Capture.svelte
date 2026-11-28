<script lang="ts">
  import { onMount } from 'svelte';
  import type { ActiveCaseDraft } from '../../../domain';
  import type { Repository } from '../../../data/repository';
  import type { LocalModelStatus } from '../../../lib/contracts';
  import type { DraftStore } from '../../../lib/drafts/activeCaseDraft';
  import { localStatus } from '../../../lib/ai/local';
  import { Badge, Banner, Button, CaseCard, Field, Icon, SegmentedControl } from '../../../ui';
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

<div class="capture">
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
  <section class="note" aria-label="Voice note" spellcheck="false">
    <div class="note-head">
      <span class="label"><Icon name="mic" size={16} /> Voice note</span>
      {#if status !== 'error'}
        <span role="status">
          <Badge tone={status === 'saved' ? 'success' : 'neutral'}>
            {status === 'saved' ? 'Saved on this device' : status === 'saving' ? 'Saving…' : status === 'opening' ? 'Opening draft…' : 'New draft'}
          </Badge>
        </span>
      {/if}
    </div>
    {#if noteOpen}
      <Field label="Field note" multiline value={draft?.note ?? ''} disabled={!draft}
        placeholder="What do you see or hear at the device?"
        oninput={(e) => noteChanged((e.currentTarget as HTMLTextAreaElement).value)} />
      <div class="note-actions">
        {#if draft}<VoiceNote append={(text) => noteChanged([draft?.note, text].filter(Boolean).join(' '))} />{/if}
        <Button variant="link" size="touch" onclick={() => noteOpen = false}>Done</Button>
      </div>
    {:else}
      <button class="quote" class:empty={!draft?.note} type="button" aria-label="Edit voice note" disabled={!draft} onclick={() => noteOpen = true}>
        <span>{draft?.note ? '“' + draft.note + '”' : 'Add a voice note'}</span>
      </button>
    {/if}
    {#if status === 'error'}
      <Banner kind="stop" title={draft ? 'Draft could not be saved on this device.' : 'Draft storage could not be opened.'}>
        {#snippet action()}<Button size="touch" onclick={() => draft ? save({}) : open()}>Retry</Button>{/snippet}
      </Banner>
    {/if}
  </section>
  {#if draft?.rawPhoto}
    <div class="primary">
      <Button variant="primary" size="touch" block icon="camera" href="#/tech/check" disabled={status !== 'saved'}>
        {model === 'unavailable' ? 'Fill card manually' : 'Check photo'}
      </Button>
    </div>
  {/if}
</div>

<style>
  .capture { display: grid; gap: var(--rb-s-4); max-width: 640px; margin-inline: auto; font: var(--rb-t-body); color: var(--rb-ink); }
  .top, .note-head { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-2); flex-wrap: wrap; }
  .note { display: grid; gap: var(--rb-s-3); min-width: 0; padding: var(--rb-s-4); border-radius: var(--rb-r-lg); background: var(--rb-surface); }
  .label { display: inline-flex; align-items: center; gap: var(--rb-s-1); font: var(--rb-t-caption); font-weight: 600; }
  .note-actions { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-2); flex-wrap: wrap; }
  .quote {
    display: grid; align-items: center; min-height: var(--rb-hit); padding: 0; border: 0; background: none; color: inherit; text-align: left;
    font: var(--rb-t-body-strong); cursor: pointer; transition: color var(--rb-dur-fast) var(--rb-ease);
  }
  .quote span { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; }
  .quote.empty { color: var(--rb-ink-muted); }
  .quote:active { color: var(--rb-ink-muted); }
  .quote:focus-visible { outline: 2px solid var(--rb-focus); outline-offset: 2px; }
  /* Photo controls sit under the primary action, as quiet links in thumb reach. */
  .primary { order: 1; }
  .capture :global(.photo-controls) { order: 2; }
  @media (prefers-reduced-motion: reduce) { .quote { transition: none; } }
</style>
