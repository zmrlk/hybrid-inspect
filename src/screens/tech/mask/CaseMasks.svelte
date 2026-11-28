<script lang="ts">
  import { onMount } from 'svelte';
  import type { ActiveCaseDraft } from '../../../domain';
  import type { FindingKind, MaskBox, PhotoCheck, PrivacyFinding } from '../../../lib/contracts';
  import type { DraftStore } from '../../../lib/drafts/activeCaseDraft';
  import type { Recheck } from '../../../lib/privacy/decide';
  import { checkMaskedExport } from './exportCheck';
  import { localStatus } from '../../../lib/ai/local';
  import { Badge, Banner, Button, Card, Photo, Text } from '../../../ui';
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
  // Without an on-device model the export is checked by code only and the technician confirms the masks later.
  let withoutModel = $state(false);
  let ready = $derived(!!result?.ok && !!draft?.maskedExport && !error && !busy);
  let findings = $derived(previousFindings ?? draft?.review?.findings ?? []);
  let hints = $derived([...new Set(findings.flatMap((f) => f.cell ? [f.cell] : []))]);
  let names = $derived(Object.fromEntries((draft?.review?.findings ?? []).flatMap((f) => f.cell ? [[f.cell, kinds[f.kind]]] : [])));

  onMount(() => {
    void localStatus().then((status) => { if (active) withoutModel = status === 'unavailable'; });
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
      const { image, result: checked, blocked } = await checkMaskedExport(original, undefined, withoutModel);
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
    <span role="status"><Text variant="body" tone="muted">Opening the local draft…</Text></span>
  {:else if !draft?.rawPhoto}
    <Text as="p" variant="body" tone="muted">Capture a photo to start masking.</Text>
    <Button variant="primary" size="touch" href="#/tech/capture">Open capture</Button>
  {:else if !draft.review}
    <Text as="p" variant="body" tone="muted">Check the original photo before masking it.</Text>
    <Button variant="primary" size="touch" href="#/tech/check">Check original</Button>
  {:else}
    <div class="workspace">
      <div class="editor">
        {#if result}
          <Text as="h2" variant="lead">Masked export</Text>
          {#if preview}<Photo fit="contain" src={preview} alt="Masked JPEG for review" />{/if}
          <Button size="touch" disabled={!!busy || conflict} onclick={() => edit(draft!.masks)}>Edit masks</Button>
        {:else}
          <Text as="h2" variant="lead">Mask personal data</Text>
          <MaskEditor image={draft.rawPhoto} boxes={draft.masks} {hints} {names} disabled={!!busy || conflict}
            onchange={edit} onerror={() => { unreadable = true; error = 'This photo cannot be displayed. Capture another photo.'; }} />
        {/if}
      </div>
      <aside><Card><div class="stack">
        <div class="line"><Text as="h2" variant="lead">Original quality</Text><Badge tone={draft.review.photoCheck === 'OK' ? 'success' : 'danger'}>{quality[draft.review.photoCheck]}</Badge></div>
        {#if draft.review.photoCheck !== 'OK'}
          <Banner kind="stop" title="Retake the original photo">Capture a clear view of the device and its nameplate.</Banner>
          <Button href="#/tech/capture" size="touch">Retake photo</Button>
        {/if}
        <div class="line"><Text as="h2" variant="lead">{previousFindings ? 'Last export findings' : 'Original findings'}</Text><Text variant="caption">{findings.length}</Text></div>
        {#if findings.length}
          <ul>{#each findings as finding}<li><Text as="strong" variant="bodyStrong">{finding.kind.replaceAll('_', ' ')} · {finding.cell ?? 'note'}</Text><Text as="p" variant="body" tone="muted">{finding.description}</Text></li>{/each}</ul>
        {:else}<Text as="p" variant="body" tone="muted">{previousFindings ? 'No personal details reported in the last check.' : 'No private details flagged in the original.'}</Text>{/if}
        {#if result?.ok}
          <div><Badge origin={result.run.origin} /></div>
          {#if result.run.data.photoCheck === 'SUBJECT_NOT_VISIBLE'}
            <Banner kind="attention" title="Device hidden">Adjust the masks so the device stays visible.</Banner>
          {:else if result.run.origin === 'manual'}
            <Banner kind="attention" title="Checked without on-device model">The export is re-encoded without photo metadata. You confirm on the next screen that your masks cover all personal data.</Banner>
          {:else if result.run.data.privacy !== 'CLEAN' || findings.length}
            <Banner kind="attention" title="Personal details may remain">Edit the masks and check the export again.</Banner>
          {/if}
        {/if}
        {#if draft.review.findings.some((f) => f.cell === null)}
          <Button variant="link" size="touch" href="#/tech/check">Review private details in the note</Button>
        {/if}
        <div class="summary"><Text variant="caption" tone="muted">{draft.masks.length} {draft.masks.length === 1 ? 'mask' : 'masks'} · Stays on this device</Text></div>
        {#if busy}<span role="status">{busy === 'saving' ? 'Saving masks…' : withoutModel ? 'Preparing the masked JPEG on this device…' : 'Reviewing the masked JPEG on this device…'}</span>{/if}
      </div></Card></aside>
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
  .screen { display: grid; gap: var(--rb-s-4); max-width: 72rem; margin: 0 auto; padding-block: var(--rb-s-4); overflow-wrap: anywhere; }
  .top { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-3); }
  /* The bottom navigation is fixed, so the single action stays reachable above it on long screens. */
  .action { position: sticky; z-index: 1; bottom: calc(var(--rb-nav-h) + var(--rb-s-2)); }
  .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  ul { margin: 0; }
  .workspace { display: grid; width: 100%; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: var(--rb-s-6); }
  .editor, .stack { min-width: 0; display: flex; flex-direction: column; align-items: stretch; gap: var(--rb-s-3); }
  .line { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-2); }
  aside { min-width: 0; align-self: start; }
  .summary { padding-top: var(--rb-s-3); border-top: 1px solid var(--rb-line); }
  ul { padding: 0; list-style: none; display: grid; gap: var(--rb-s-2); }
  li :global(strong) { text-transform: capitalize; }
  @media (max-width: 760px) {
    .workspace { grid-template-columns: minmax(0, 1fr); gap: var(--rb-s-4); }
  }
</style>
