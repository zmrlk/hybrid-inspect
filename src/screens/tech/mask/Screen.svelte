<script lang="ts">
  import { onMount } from 'svelte';
  import type { ActiveCaseDraft } from '../../../domain';
  import type { MaskBox, PhotoCheck, PrivacyFinding } from '../../../lib/contracts';
  import { openDraftStore, type DraftStore } from '../../../lib/drafts/activeCaseDraft';
  import { canEscalate, recheckMaskedExport, type Recheck } from '../../../lib/privacy/decide';
  import { maskForCloud } from '../../../lib/privacy/payload';
  import { Badge, Banner, Button } from '../../../ui';
  import MaskEditor from './MaskEditor.svelte';

  const quality: Record<PhotoCheck, string> = {
    OK: 'Clear', BLURRY: 'Blurry', SUBJECT_NOT_VISIBLE: 'Device not visible', NAMEPLATE_UNREADABLE: 'Nameplate unreadable',
  };
  let store: DraftStore | undefined;
  let active = true;
  let loading = $state(true);
  let draft = $state.raw<ActiveCaseDraft | null>(null);
  let busy = $state<'saving' | 'checking' | null>(null);
  let result = $state.raw<Recheck | null>(null);
  let error = $state('');
  let unreadable = $state(false);
  let conflict = $state(false);
  let preview = $state('');
  let previousFindings = $state.raw<PrivacyFinding[] | null>(null);
  let ready = $derived(!!result?.ok && !!draft?.maskedExport && !error && !busy);
  let findings = $derived(previousFindings ?? draft?.review?.findings ?? []);
  let hints = $derived([...new Set(findings.flatMap((f) => f.cell ? [f.cell] : []))]);

  onMount(() => {
    async function load() {
      const id = new URLSearchParams(location.search).get('case');
      if (id) {
        const opened = await openDraftStore();
        if (!active) { opened.close(); return; }
        store = opened;
        draft = await store.load(id);
      }
    }
    load().catch(() => { error = 'The draft could not be opened on this device.'; }).finally(() => { loading = false; });
    return () => { active = false; store?.close(); };
  });

  $effect(() => {
    if (!result) { preview = ''; return; }
    const url = URL.createObjectURL(result.image);
    preview = url;
    return () => URL.revokeObjectURL(url);
  });

  async function save(original: ActiveCaseDraft, masks: MaskBox[], maskedExport: Blob | null) {
    if (!store || !active) return false;
    const current = await store.load(original.id);
    if (!active) return false;
    if (current?.updatedAt !== original.updatedAt) {
      conflict = true;
      error = 'This draft changed in another view. Reopen it to use the latest photo and masks.';
      return false;
    }
    const next = { ...original, masks, maskedExport, updatedAt: new Date().toISOString() };
    await store.save(next);
    draft = next;
    return true;
  }

  async function edit(masks: MaskBox[]) {
    if (!draft || busy || conflict) return;
    busy = 'saving';
    error = '';
    try {
      if (await save(draft, masks, null)) result = null;
    } catch {
      error = 'Your change could not be saved. Try again.';
    } finally { busy = null; }
  }

  async function check() {
    if (!draft?.rawPhoto || !draft.review || busy || conflict || unreadable) return;
    busy = 'checking';
    error = '';
    result = null;
    try {
      // A retry must revoke any previous export before the potentially slow local review.
      if (draft.maskedExport && !(await save(draft, draft.masks, null))) return;
      const original = draft;
      const image = await maskForCloud(original.rawPhoto!, original.masks);
      const checked = await recheckMaskedExport(image, original.card);
      if (!active) return;
      // Approval belongs to the next screen. All other shared privacy rules apply here.
      const blocked = canEscalate(checked, null, { originalReview: original.review }).reasons.some((r) => r.code !== 'not_approved');
      if (await save(original, original.masks, blocked ? null : image)) {
        result = checked;
        if (checked.ok) previousFindings = checked.run.data.findings;
      }
    } catch {
      error = 'The export could not be prepared or saved on this device. Try again.';
    } finally { busy = null; }
  }
</script>

<section class="screen">
  <header><div><h1>Mask</h1>{#if draft?.card.equipment}<p>{draft.card.equipment}</p>{/if}</div>
    {#if draft?.rawPhoto && draft.review}
        {#if ready}
          <Button variant="primary" size="touch" href="#/tech/approve">Continue to approval</Button>
        {:else}
          <Button variant="primary" size="touch" disabled={!!busy || conflict || unreadable} onclick={check}>
            {busy === 'checking' ? 'Checking export…' : result ? 'Recheck export' : 'Check masked export'}
          </Button>
        {/if}
    {/if}
  </header>
  {#if error}<Banner kind="stop" title={error} />{/if}
  {#if loading}
    <p role="status">Opening the local draft…</p>
  {:else if !draft?.rawPhoto}
    <p>Capture a photo to start masking.</p>
    <Button variant="primary" size="touch" href="#/tech/capture">Open capture</Button>
  {:else if !draft.review}
    <p>Check the original photo before masking it.</p>
    <Button variant="primary" size="touch" href="#/tech/check">Check original</Button>
  {:else}
    <div class="workspace">
      <div class="editor">
        {#if result}
          <h2>Masked export</h2>
          <div class="export"><img src={preview || undefined} alt="Masked JPEG checked on this device" /></div>
          <Button size="touch" disabled={!!busy || conflict} onclick={() => edit(draft!.masks)}>Edit masks</Button>
        {:else}
          <h2>Mask personal data</h2>
          <p>Drag over private details or choose a grid area.</p>
          <MaskEditor image={draft.rawPhoto} boxes={draft.masks} {hints} disabled={!!busy || conflict}
            onchange={edit} onerror={() => { unreadable = true; error = 'This photo cannot be displayed. Capture another photo.'; }} />
        {/if}
      </div>
      <aside>
        <div class="line"><h2>Original quality</h2><Badge tone={draft.review.photoCheck === 'OK' ? 'success' : 'danger'}>{quality[draft.review.photoCheck]}</Badge></div>
        {#if draft.review.photoCheck !== 'OK'}
          <Banner kind="stop" title="Retake the original photo">A clearer export cannot clear a failed original.</Banner>
          <Button href="#/tech/capture" size="touch">Retake photo</Button>
        {/if}
        <div class="line"><h2>{previousFindings ? 'Last export findings' : 'Original findings'}</h2><span>{findings.length}</span></div>
        {#if findings.length}
          <ul>{#each findings as finding}<li><strong>{finding.kind.replaceAll('_', ' ')} · {finding.cell ?? 'note'}</strong><p>{finding.description}</p></li>{/each}</ul>
        {:else}<p>{previousFindings ? 'No personal details reported in the last check.' : 'No private details flagged in the original.'}</p>{/if}
        {#if result?.ok}
          <div><Badge origin={result.run.origin} /></div>
          {#if result.run.data.photoCheck === 'SUBJECT_NOT_VISIBLE'}
            <Banner kind="attention" title="Device hidden">Adjust the masks so the device stays visible.</Banner>
          {:else if result.run.data.privacy !== 'CLEAN' || findings.length}
            <Banner kind="attention" title="Personal details may remain">Edit the masks and check the export again.</Banner>
          {/if}
        {:else if result}
          <Banner kind="stop" title="On-device check failed">Keep the draft here. Retry when the local model is available.</Banner>
        {/if}
        {#if draft.review.findings.some((f) => f.cell === null)}
          <a class="note" href="#/tech/check">Review private details in the note</a>
        {/if}
        <div class="summary">{draft.masks.length} {draft.masks.length === 1 ? 'mask' : 'masks'} · Stays on this device</div>
        {#if busy}<span role="status">{busy === 'saving' ? 'Saving masks…' : 'Reviewing the masked JPEG on this device…'}</span>{/if}
      </aside>
    </div>
  {/if}
</section>

<style>
  .screen { display: grid; justify-items: start; gap: var(--rb-s-5); font: var(--rb-t-body); color: var(--rb-ink); overflow-wrap: anywhere; }
  header { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-4); }
  header div { min-width: 0; }
  header p { margin-top: var(--rb-s-1); }
  h1, h2, p, ul { margin: 0; }
  h1 { font: var(--rb-t-display); }
  h2 { font: var(--rb-t-lead); }
  p, .summary { color: var(--rb-ink-muted); }
  .workspace { display: grid; width: 100%; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: var(--rb-s-6); }
  .editor, aside { min-width: 0; display: flex; flex-direction: column; align-items: stretch; gap: var(--rb-s-3); }
  .line { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-2); }
  .line span, .summary { font: var(--rb-t-caption); }
  aside { padding: var(--rb-s-5); align-self: start; background: var(--rb-bg); border-radius: var(--rb-r-md); }
  .summary { padding-top: var(--rb-s-3); border-top: 1px solid var(--rb-line); }
  ul { padding: 0; list-style: none; display: grid; gap: var(--rb-s-2); }
  li strong { font: var(--rb-t-body-strong); text-transform: capitalize; }
  .note { display: inline-flex; align-items: center; min-height: var(--rb-hit); color: var(--rb-ink); text-underline-offset: var(--rb-s-1); border-radius: var(--rb-r-sm); transition: background-color var(--rb-dur-fast) var(--rb-ease); }
  .note:active { background: var(--rb-surface-strong); }
  .note:focus-visible { outline: 2px solid var(--rb-focus); outline-offset: 2px; }
  @media (prefers-reduced-motion: reduce) { .note { transition: none; } }
  .export { display: grid; place-items: center; background: var(--rb-surface); border-radius: var(--rb-r-md); overflow: hidden; }
  .export img { max-width: 100%; max-height: 55vh; }
  @media (max-width: 760px) {
    header { flex-direction: column; align-items: stretch; }
    .workspace { grid-template-columns: minmax(0, 1fr); gap: var(--rb-s-4); }
    aside { padding: var(--rb-s-4); }
  }
</style>
