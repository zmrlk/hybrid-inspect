<script lang="ts">
  import { onMount } from 'svelte';
  import type { ActiveCaseDraft } from '../../../domain';
  import type { FindingKind, MaskBox, PhotoCheck, PrivacyFinding } from '../../../lib/contracts';
  import type { DraftStore } from '../../../lib/drafts/activeCaseDraft';
  import type { Recheck } from '../../../lib/privacy/decide';
  import { checkMaskedExport } from './exportCheck';
  import { Badge, Banner, Button } from '../../../ui';
  import MaskEditor from './MaskEditor.svelte';

  const quality: Record<PhotoCheck, string> = {
    OK: 'Clear', BLURRY: 'Blurry', SUBJECT_NOT_VISIBLE: 'Device not visible', NAMEPLATE_UNREADABLE: 'Nameplate unreadable',
  };
  const kinds: Record<FindingKind, string> = {
    face: 'Face', name_badge: 'Badge', id_document: 'ID', phone_number: 'Phone', email: 'Email', address: 'Address', other: 'Mask',
  };
  let { caseId, store }: { caseId: string; store: DraftStore } = $props();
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
  let names = $derived(Object.fromEntries((draft?.review?.findings ?? []).flatMap((f) => f.cell ? [[f.cell, kinds[f.kind]]] : [])));

  onMount(() => {
    store.load(caseId)
      .then((loaded) => { if (active) draft = loaded; })
      .catch(() => { error = 'The draft could not be opened on this device.'; })
      .finally(() => { loading = false; });
    return () => { active = false; };
  });

  $effect(() => {
    if (!result) { preview = ''; return; }
    const url = URL.createObjectURL(result.image);
    preview = url;
    return () => URL.revokeObjectURL(url);
  });

  async function save(original: ActiveCaseDraft, masks: MaskBox[], maskedExport: Blob | null) {
    if (!active) return false;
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
      const { image, result: checked, blocked } = await checkMaskedExport(original);
      if (!active) return;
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
  <div class="top">
    <Button href="#/tech/approve" variant="link" icon="back">Leaves</Button>
    {#if draft}<Badge tone="neutral">{draft.masks.length} mask(s)</Badge>{/if}
  </div>
  <h1 class="visually-hidden">Mask</h1>
  {#if error}<Banner kind="stop" title={error} />
  {:else if result && !result.ok}
    <Banner kind="stop" title="On-device check failed">Retry when the local model is available. Your draft stays here.</Banner>
  {/if}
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
          <div class="export"><img src={preview || undefined} alt="Masked JPEG for review" /></div>
          <Button size="touch" disabled={!!busy || conflict} onclick={() => edit(draft!.masks)}>Edit masks</Button>
        {:else}
          <h2>Mask personal data</h2>
          <MaskEditor image={draft.rawPhoto} boxes={draft.masks} {hints} {names} disabled={!!busy || conflict}
            onchange={edit} onerror={() => { unreadable = true; error = 'This photo cannot be displayed. Capture another photo.'; }} />
        {/if}
      </div>
      <aside>
        <div class="line"><h2>Original quality</h2><Badge tone={draft.review.photoCheck === 'OK' ? 'success' : 'danger'}>{quality[draft.review.photoCheck]}</Badge></div>
        {#if draft.review.photoCheck !== 'OK'}
          <Banner kind="stop" title="Retake the original photo">Capture a clear view of the device and its nameplate.</Banner>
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
        {/if}
        {#if draft.review.findings.some((f) => f.cell === null)}
          <a class="note" href="#/tech/check">Review private details in the note</a>
        {/if}
        <div class="summary">{draft.masks.length} {draft.masks.length === 1 ? 'mask' : 'masks'} · Stays on this device</div>
        {#if busy}<span role="status">{busy === 'saving' ? 'Saving masks…' : 'Reviewing the masked JPEG on this device…'}</span>{/if}
      </aside>
    </div>
    <div class="action">
      {#if ready}
        <Button variant="primary" size="touch" block href="#/tech/approve">Continue to approval</Button>
      {:else}
        <Button variant="primary" size="touch" block disabled={!!busy || conflict || unreadable} onclick={check}>
          {busy === 'checking' ? 'Checking export…' : result ? 'Recheck export' : 'Check masked export'}
        </Button>
      {/if}
    </div>
  {/if}
</section>

<style>
  .screen { display: grid; gap: var(--rb-s-4); max-width: 72rem; margin: 0 auto; padding-block: var(--rb-s-4); font: var(--rb-t-body); color: var(--rb-ink); overflow-wrap: anywhere; }
  .top { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-3); }
  /* The bottom navigation is fixed, so the single action stays reachable above it on long screens. */
  .action { position: sticky; z-index: 1; bottom: calc(var(--rb-nav-h) + var(--rb-s-2)); }
  .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  h2, p, ul { margin: 0; }
  h2 { font: var(--rb-t-lead); }
  p, .summary { color: var(--rb-ink-muted); }
  .workspace { display: grid; width: 100%; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: var(--rb-s-6); }
  .editor, aside { min-width: 0; display: flex; flex-direction: column; align-items: stretch; gap: var(--rb-s-3); }
  .line { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-2); }
  .line span, .summary { font: var(--rb-t-caption); }
  aside { padding: var(--rb-s-4); align-self: start; background: var(--rb-surface); border: 1px solid var(--rb-line); border-radius: var(--rb-r-xl); }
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
    .workspace { grid-template-columns: minmax(0, 1fr); gap: var(--rb-s-4); }
    aside { padding: var(--rb-s-4); }
  }
</style>
