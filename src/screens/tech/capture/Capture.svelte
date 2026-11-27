<script lang="ts">
  import { onMount } from 'svelte';
  import type { ActiveCaseDraft } from '../../../domain';
  import type { DraftStore } from '../../../lib/drafts/activeCaseDraft';
  import { Banner, Button, Field, Icon } from '../../../ui';
  import { openCaptureDraft, type MaterialEdit } from './draft';
  import Photo from './Photo.svelte';
  import VoiceNote from './VoiceNote.svelte';

  let { caseId, store }: { caseId: string; store: DraftStore } = $props();
  let draft = $state.raw<ActiveCaseDraft | null>(null);
  let status = $state<'opening' | 'empty' | 'saving' | 'saved' | 'error'>('opening');
  let active = false;
  let editor: Awaited<ReturnType<typeof openCaptureDraft>>;
  let offline = $state(!navigator.onLine);

  async function open() {
    status = 'opening';
    try {
      editor = await openCaptureDraft(caseId, store);
      if (!active) return;
      draft = editor.draft;
      status = draft.rawPhoto || draft.note ? 'saved' : 'empty';
    } catch { if (active) status = 'error'; }
  }

  onMount(() => {
    active = true;
    void open();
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
  <header>
    <div class="heading">
      <h1>Capture</h1>
      {#if draft?.rawPhoto}
        <Button variant="primary" icon="chev" size="touch" href="#/tech/check" disabled={status !== 'saved'}>Review photo</Button>
      {/if}
    </div>
    <p><Icon name="lock" size={16} /> Only approved material is shared with the service network.</p>
  </header>
  {#if offline}<Banner kind="offline" title="Offline. You can still capture and edit." />{/if}
  <div class="layout">
    <Photo photo={draft?.rawPhoto ?? null} disabled={!draft}
      onphoto={(rawPhoto) => { if (draft) void save({ rawPhoto }); }} />
    <section class="details" aria-label="Draft details" spellcheck="false">
      <Field label="Field note" multiline value={draft?.note ?? ''} disabled={!draft}
        placeholder="What do you see or hear at the device?"
        oninput={(e) => noteChanged((e.currentTarget as HTMLTextAreaElement).value)} />
      <div class="note-actions">
        {#if status === 'error'}
          <Banner kind="stop" title={draft ? 'Draft could not be saved on this device.' : 'Draft storage could not be opened.'}>
            {#snippet action()}<Button size="touch" onclick={() => draft ? save({}) : open()}>Retry</Button>{/snippet}
          </Banner>
        {:else}
          <p class="state" role="status">
            <Icon name={status === 'saved' ? 'check' : 'cases'} size={16} />
            {status === 'saved' ? 'Saved on this device' : status === 'saving' ? 'Saving…' : status === 'opening' ? 'Opening draft…' : 'New draft'}
          </p>
        {/if}
        {#if draft}<VoiceNote append={(text) => noteChanged([draft?.note, text].filter(Boolean).join(' '))} />{/if}
      </div>
    </section>
  </div>
</div>

<style>
  .capture { display: grid; gap: var(--rb-s-5); font: var(--rb-t-body); color: var(--rb-ink); }
  header { display: grid; gap: var(--rb-s-2); }
  .heading { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-3); flex-wrap: wrap; }
  h1 { font: var(--rb-t-display); }
  header p, .state { display: flex; align-items: center; gap: var(--rb-s-2); color: var(--rb-ink-muted); }
  .layout { display: grid; gap: var(--rb-s-6); grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); }
  .details { display: grid; gap: var(--rb-s-3); align-content: start; min-width: 0; padding: var(--rb-s-5); align-self: start; background: var(--rb-bg); border: 1px solid var(--rb-line); border-radius: var(--rb-r-md); }
  .note-actions { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-2); flex-wrap: wrap; }
  .state { font: var(--rb-t-caption); }
  @media (max-width: 46rem) {
    .capture, .layout { gap: var(--rb-s-4); }
    .layout { grid-template-columns: minmax(0, 1fr); }
    .details { padding: var(--rb-s-4); }
  }
</style>
