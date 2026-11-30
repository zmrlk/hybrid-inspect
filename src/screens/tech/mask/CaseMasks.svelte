<script lang="ts">
  import { strings as s, cellLabel, findingLabel } from './strings';
  import { onMount, tick } from 'svelte';
  import type { ActiveCaseDraft } from '../../../domain';
  import type { FindingKind, MaskBox, PhotoCheck, PrivacyFinding } from '../../../lib/contracts';
  import type { DraftStore } from '../../../lib/drafts/activeCaseDraft';
  import type { Recheck } from '../../../lib/privacy/decide';
  import { checkMaskedExport } from './exportCheck';
  import { localStatus } from '../../../lib/ai/local';
  import { Badge, Banner, Button, Card, Photo, Text } from '../../../ui';
  import MaskEditor from './MaskEditor.svelte';

  const quality: Record<PhotoCheck, string> = $derived({
    OK: s.qualityClear, BLURRY: s.qualityBlurry, SUBJECT_NOT_VISIBLE: s.deviceMissing, NAMEPLATE_UNREADABLE: s.plateUnreadable,
  });
  const kinds: Record<FindingKind, string> = $derived({
    face: s.face, name_badge: s.badge, id_document: s.idDocument, phone_number: s.phone, email: s.email, address: s.address, other: s.mask,
  });
  let { caseId, store }: { caseId: string; store: DraftStore } = $props();
  let active = true;
  let loading = $state(true);
  let draft = $state.raw<ActiveCaseDraft | null>(null);
  let busy = $state<'saving' | 'checking' | null>(null);
  let result = $state.raw<Recheck | null>(null);
  let error = $state('');
  let action = $state<HTMLDivElement>();
  let reveal = false;
  // The result banner and the masked preview arrive after a check and can push the next action below the fold.
  function revealAction() {
    if (reveal && active) action?.scrollIntoView({ block: 'nearest' });
  }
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
      .catch(() => { error = s.openFailed; })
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
      error = s.draftChanged;
      return false;
    }
    const next = { ...original, masks, maskedExport, updatedAt: new Date().toISOString() };
    await store.save(next);
    draft = next;
    return true;
  }

  async function edit(masks: MaskBox[]) {
    if (!draft || busy || conflict) return;
    reveal = false;
    busy = 'saving';
    error = '';
    try {
      if (await save(draft, masks, null)) result = null;
    } catch {
      error = s.saveFailed;
    } finally { busy = null; }
  }

  async function check() {
    if (!draft?.rawPhoto || !draft.review || busy || conflict || unreadable) return;
    busy = 'checking';
    error = '';
    result = null;
    reveal = false;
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
      error = s.exportFailed;
    } finally { busy = null; }
    reveal = true;
    await tick();
    revealAction();
  }
</script>

<section class="screen">
  <div class="top">
    <Button href="#/tech/approve" variant="link" icon="back">{s.backToExport}</Button>
    {#if draft}<Badge tone="neutral">{s.maskCount(draft.masks.length)}</Badge>{/if}
  </div>
  <h1 class="visually-hidden">{s.mask}</h1>
  {#if error}<Banner kind="stop" title={error} />
  {:else if result && !result.ok}
    <Banner kind="stop" title={s.checkFailed}>{s.retryHint}</Banner>
  {/if}
  {#if loading}
    <span role="status"><Text variant="body" tone="muted">{s.opening}</Text></span>
  {:else if !draft?.rawPhoto}
    <Text as="p" variant="body" tone="muted">{s.captureHint}</Text>
    <Button variant="primary" size="touch" href="#/tech/capture">{s.openCapture}</Button>
  {:else if !draft.review}
    <Text as="p" variant="body" tone="muted">{s.checkHint}</Text>
    <Button variant="primary" size="touch" href="#/tech/check">{s.checkOriginal}</Button>
  {:else}
    <div class="workspace">
      <div class="editor">
        {#if result}
          <Text as="h2" variant="lead">{s.exportTitle}</Text>
          {#if preview}<Photo fit="contain" src={preview} alt={s.exportAlt} onload={revealAction} />{/if}
          <Button size="touch" disabled={!!busy || conflict} onclick={() => edit(draft!.masks)}>{s.editMasks}</Button>
        {:else}
          <Text as="h2" variant="lead">{s.editorTitle}</Text>
          <MaskEditor image={draft.rawPhoto} boxes={draft.masks} {hints} {names} disabled={!!busy || conflict}
            onchange={edit} onerror={() => { unreadable = true; error = s.displayFailed; }} />
        {/if}
      </div>
      <aside><Card><div class="stack">
        <div class="line"><Text as="h2" variant="lead">{s.qualityTitle}</Text><Badge tone={draft.review.photoCheck === 'OK' ? 'success' : 'danger'}>{quality[draft.review.photoCheck]}</Badge></div>
        {#if draft.review.photoCheck !== 'OK'}
          <Banner kind="stop" title={s.retakeTitle}>{s.retakeHint}</Banner>
          <Button href="#/tech/capture" size="touch">{s.retake}</Button>
        {/if}
        <div class="line"><Text as="h2" variant="lead">{previousFindings ? s.exportFindings : s.originalFindings}</Text><Text variant="caption">{findings.length}</Text></div>
        {#if findings.length}
          <ul>{#each findings as finding}<li><Text as="strong" variant="bodyStrong">{findingLabel(finding.kind)} · {finding.cell ? cellLabel(finding.cell) : s.noteLocation}</Text><Text as="p" variant="body" tone="muted">{finding.description}</Text></li>{/each}</ul>
        {:else if draft.review.source === 'code_only' || (result?.ok && result.run.origin === 'manual')}<Text as="p" variant="body">{s.notChecked}</Text>
        {:else}<Text as="p" variant="body" tone="muted">{previousFindings ? s.noExportFindings : s.noOriginalFindings}</Text>{/if}
        {#if result?.ok}
          <div><Badge origin={result.run.origin} /></div>
          {#if result.run.data.photoCheck === 'SUBJECT_NOT_VISIBLE'}
            <Banner kind="attention" title={s.hiddenDevice}>{s.adjustMasks}</Banner>
          {:else if result.run.origin === 'manual'}
            <Banner kind="attention" title={s.noModel}>{s.confirmHint}</Banner>
          {:else if result.run.data.privacy !== 'CLEAN' || findings.length}
            <Banner kind="attention" title={s.privacyWarning}>{s.recheckHint}</Banner>
          {/if}
        {/if}
        {#if draft.review.findings.some((f) => f.cell === null)}
          <Button variant="link" size="touch" href="#/tech/check">{s.reviewNote}</Button>
        {/if}
        <div class="summary"><Text variant="caption" tone="muted">{s.localMaskSummary(draft.masks.length)}</Text></div>
        {#if busy}<span role="status">{busy === 'saving' ? s.saving : withoutModel ? s.preparing : s.reviewing}</span>{/if}
      </div></Card></aside>
    </div>
    <div bind:this={action}>
      {#if ready}
        <Button variant="primary" size="touch" block href="#/tech/approve">{s.continueApproval}</Button>
      {:else}
        <Button variant="primary" size="touch" block disabled={!!busy || conflict || unreadable} onclick={check}>
          {busy === 'checking' ? s.checking : result ? s.recheck : s.checkExport}
        </Button>
      {/if}
    </div>
  {/if}
</section>

<style>
  .screen { display: grid; gap: var(--rb-s-4); max-width: 72rem; margin: 0 auto; padding-block: var(--rb-s-4); overflow-wrap: anywhere; }
  .top { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-3); }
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
