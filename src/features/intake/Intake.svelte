<script lang="ts">
  import { onMount } from 'svelte';
  import type {
    AiOrigin, AiRun, FindingKind, GridCell, InspectionGateway, LocalModelStatus, LocalReview, PhotoCheck, ServiceCard, WarrantyVerdict,
  } from '../../lib/contracts';
  import { GRID_CELLS } from '../../lib/contracts';
  import Camera from './Camera.svelte';
  import CardForm from './CardForm.svelte';
  import { loadDemoCases, noteForGateway, type DemoCase } from './presets';
  import CloudConsent from '../setup/CloudConsent.svelte';
  import ManualCard from '../setup/ManualCard.svelte';
  import ModelReadiness from '../setup/ModelReadiness.svelte';
  import { buildPayload } from '../result/payload';
  import Verdict from '../result/Verdict.svelte';

  let { gateway, fixture }: { gateway: InspectionGateway; fixture: boolean } = $props();

  type Phase = 'capture' | 'camera' | 'consent' | 'reviewing' | 'review' | 'manual' | 'error' | 'resolving' | 'result';

  const WARRANTY_PDF = '/demo/warranty-hx.pdf';

  const EMPTY_CARD: ServiceCard = { equipment: null, serialNumber: null, symptom: null, workDone: null, nextStep: null, severity: null };

  const PHOTO_CHECK: Record<PhotoCheck, { tone: string; title: string; hint: string }> = {
    OK: { tone: 'success', title: 'Photo is usable', hint: 'Device and nameplate are in frame.' },
    BLURRY: { tone: 'danger', title: 'Photo is blurry', hint: 'Hold the camera steady and retake the photo.' },
    SUBJECT_NOT_VISIBLE: { tone: 'danger', title: 'Pump not in frame', hint: 'Point the camera at the pump and retake the photo.' },
    NAMEPLATE_UNREADABLE: { tone: 'danger', title: 'Nameplate unreadable', hint: 'Move closer to the nameplate and avoid glare.' },
  };
  const FINDING: Record<FindingKind, string> = {
    face: 'Face', name_badge: 'Name badge', id_document: 'ID document', phone_number: 'Phone number',
    email: 'Email address', address: 'Address', other: 'Personal data',
  };
  const ORIGIN: Record<AiOrigin, string> = {
    on_device: 'On this device', in_cloud: 'In the cloud', manual: 'Entered manually', demo_fixture: 'Demo fixture',
  };

  let phase = $state<Phase>('capture');
  let photo = $state<Blob | null>(null);
  let note = $state('');
  let demo = $state<DemoCase | null>(null);
  let cases = $state<DemoCase[]>([]);
  let dragging = $state(false);
  let run = $state<AiRun<LocalReview> | null>(null);
  let card = $state<ServiceCard | null>(null);
  let approved = $state(false);
  let error = $state('');
  let inCloud = $state(false);
  let cardPhase = $state<'review' | 'manual'>('review');
  let verdict = $state<AiRun<WarrantyVerdict> | null>(null);
  let resolveError = $state('');
  let model = $state<LocalModelStatus | 'checking'>('checking');
  let progress = $state<number | null>(null);
  let prepareError = $state('');

  let photoUrl = $derived(photo ? URL.createObjectURL(photo) : null);
  $effect(() => {
    const url = photoUrl;
    return () => { if (url) URL.revokeObjectURL(url); };
  });

  let review = $derived(run?.data ?? null);
  let flagged = $derived(new Set<GridCell>(review?.findings.flatMap((f) => (f.cell ? [f.cell] : [])) ?? []));
  let blockedReason = $derived(
    !review ? null
      : review.photoCheck !== 'OK' ? 'Retake the photo before approving the card.'
      : review.privacy === 'PERSONAL_DATA' ? 'Mask the personal data in the photo before approving the card.'
      : null,
  );

  onMount(async () => {
    loadDemoCases().then((c) => (cases = c));
    model = await gateway.localModelStatus().catch(() => 'unavailable' as const);
  });

  // Must stay a direct click handler: Chrome only starts the model download inside a user gesture.
  async function prepare() {
    prepareError = '';
    progress = 0;
    model = 'downloading';
    try {
      await gateway.prepareLocalModel((f) => (progress = f));
      model = 'available';
    } catch (e) {
      prepareError = `Download failed: ${e instanceof Error ? e.message : String(e)}`;
      model = await gateway.localModelStatus().catch(() => 'unavailable' as const);
    }
  }

  function manual() {
    run = null;
    card = { ...EMPTY_CARD, symptom: note.trim() || null };
    approved = false;
    phase = 'manual';
  }

  // Runs only on an approved card: the cloud receives exactly what the user approved.
  async function resolve() {
    if (!photo || !card || !approved) return;
    cardPhase = phase === 'manual' ? 'manual' : 'review';
    resolveError = '';
    phase = 'resolving';
    try {
      verdict = await gateway.resolveWarranty(await buildPayload(card, photo));
      phase = 'result';
    } catch (e) {
      resolveError = `The warranty check did not finish: ${e instanceof Error ? e.message : String(e)}`;
      phase = cardPhase;
    }
  }

  function setPhoto(blob: Blob, preset: DemoCase | null = null) {
    photo = blob;
    demo = preset;
    if (preset) note = preset.note;
    phase = 'capture';
  }

  function pickFile(e: Event & { currentTarget: HTMLInputElement }) {
    const file = e.currentTarget.files?.[0];
    if (file) setPhoto(file);
    e.currentTarget.value = '';
  }

  function drop(e: DragEvent) {
    e.preventDefault();
    dragging = false;
    const file = [...(e.dataTransfer?.files ?? [])].find((f) => f.type.startsWith('image/'));
    if (file) setPhoto(file);
  }

  async function pickDemo(c: DemoCase) {
    const res = await fetch(c.file);
    if (res.ok) setPhoto(await res.blob(), c);
  }

  async function start(cloud = inCloud) {
    if (!photo) return;
    inCloud = cloud;
    phase = 'reviewing';
    error = '';
    const text = demo ? noteForGateway({ ...demo, note }, fixture) : note;
    try {
      run = cloud ? await gateway.reviewInCloudWithConsent(photo, text) : await gateway.reviewLocally(photo, text);
      card = { ...run.data.card };
      approved = false;
      phase = 'review';
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
      phase = 'error';
    }
  }

  function retake() {
    photo = null;
    demo = null;
    run = null;
    card = null;
    approved = false;
    inCloud = false;
    verdict = null;
    resolveError = '';
    phase = 'capture';
  }

  function restart() {
    retake();
    note = '';
  }
</script>

{#snippet warranty()}
  {#if resolveError}
    <div class="notice danger" role="alert"><p>{resolveError}</p></div>
  {/if}
  {#if approved}
    <div class="block">
      <button class="btn primary" onclick={resolve} disabled={!photo}>Check warranty in the cloud</button>
      <p class="hint">{photo ? 'Sends only the approved card and photo.' : 'Add a photo of the nameplate first.'}</p>
    </div>
  {/if}
{/snippet}

<div class="layout">
  <section class="photo-pane" aria-label="Photo">
    {#if phase === 'camera'}
      <Camera oncapture={(b) => setPhoto(b)} oncancel={() => (phase = 'capture')} />
    {:else if photoUrl}
      <figure class="photo">
        <img src={photoUrl} alt={demo ? `Demo photo ${demo.id}` : 'Photo to inspect'} />
        {#if flagged.size}
          <div class="grid" aria-hidden="true">
            {#each GRID_CELLS as cell (cell)}<span class:flagged={flagged.has(cell)}></span>{/each}
          </div>
        {/if}
      </figure>
      {#if phase === 'capture' || phase === 'error' || (phase === 'review' && review?.photoCheck !== 'OK')}
        <div class="photo-actions">
          <label class="btn">Choose another file<input type="file" accept="image/*" onchange={pickFile} hidden /></label>
          <button class="btn" onclick={() => (phase = 'camera')}>Use camera</button>
        </div>
      {/if}
    {:else}
      <label
        class="drop"
        class:dragging
        ondragover={(e) => { e.preventDefault(); dragging = true; }}
        ondragleave={() => (dragging = false)}
        ondrop={drop}
      >
        <span class="drop-title">Add a photo of the pump, nameplate or damage</span>
        <span class="hint">Drop an image here, choose a file or use the camera.</span>
        <span class="btn">Choose file</span>
        <input type="file" accept="image/*" capture="environment" onchange={pickFile} class="visually-hidden" />
      </label>
      <button class="btn camera-btn" onclick={() => (phase = 'camera')}>Use camera</button>
    {/if}
  </section>

  <section class="side" aria-live="polite">
    {#if phase === 'capture' || phase === 'camera'}
      <ModelReadiness status={model} {progress} error={prepareError} onprepare={prepare} />
      {#if cases.length}
        <div class="block">
          <h2 class="label">Demo photos</h2>
          <div class="thumbs">
            {#each cases as c (c.id)}
              <button class="thumb" class:on={demo?.id === c.id} onclick={() => pickDemo(c)} aria-label={`Use demo photo ${c.id}`} aria-pressed={demo?.id === c.id}>
                <img src={c.file} alt="" loading="lazy" />
              </button>
            {/each}
          </div>
        </div>
      {/if}
      <label class="block">
        <span class="label">Technician note</span>
        <textarea class="field" rows="4" bind:value={note} placeholder="What did you see, hear or do?"></textarea>
      </label>
      <div class="block">
        {#if model === 'available'}
          <button class="btn primary" onclick={() => start(false)} disabled={!photo}>Review on this device</button>
          <p class="hint">The photo is checked on this device. Nothing is uploaded at this step.</p>
        {:else if model !== 'checking'}
          <button class="btn primary" onclick={() => (phase = 'consent')} disabled={!photo}>Review in the cloud</button>
          <p class="hint">Asks for your consent first: the photo would leave this device.</p>
        {/if}
        <button class="btn link manual-link" onclick={manual}>Fill in the card manually</button>
      </div>
    {:else if phase === 'consent'}
      <CloudConsent onconsent={() => start(true)} oncancel={() => (phase = 'capture')} />
    {:else if phase === 'manual' && card}
      <ManualCard bind:card bind:approved />
      {@render warranty()}
      <button class="btn link restart" onclick={restart}>Start a new inspection</button>
    {:else if phase === 'resolving'}
      <p class="status">Checking the warranty terms in the cloud…</p>
      <p class="hint">Only the approved card and photo were sent.</p>
      <div class="skeleton" aria-hidden="true">
        <span class="sk sk-block"></span>
        {#each Array(3) as _, i (i)}<span class="sk sk-label"></span><span class="sk sk-field"></span>{/each}
      </div>
    {:else if phase === 'result' && verdict}
      <Verdict run={verdict} pdfUrl={WARRANTY_PDF} onrestart={restart} />
    {:else if phase === 'reviewing'}
      <p class="status">{inCloud ? 'Checking the photo in the cloud…' : 'Checking the photo on this device…'}</p>
      <div class="skeleton" aria-hidden="true">
        <span class="sk sk-line"></span><span class="sk sk-line sk-short"></span>
        {#each Array(5) as _, i (i)}<span class="sk sk-label"></span><span class="sk sk-field"></span>{/each}
      </div>
    {:else if phase === 'error'}
      <div class="notice danger" role="alert">
        <h2>The review did not finish</h2>
        <p>{error}</p>
      </div>
      <div class="row-actions">
        <button class="btn primary" onclick={() => start()}>Try again</button>
        <button class="btn link" onclick={restart}>Start over</button>
      </div>
    {:else if review && card && run}
      <p class="origin label">Reviewed: {ORIGIN[run.origin]} · <span class="num">{run.ms} ms</span></p>
      <div class="checks">
        <div class="check">
          <span class="tag {PHOTO_CHECK[review.photoCheck].tone}">{PHOTO_CHECK[review.photoCheck].title}</span>
          <p class="hint">{PHOTO_CHECK[review.photoCheck].hint}</p>
        </div>
        <div class="check">
          {#if review.privacy === 'CLEAN'}
            <span class="tag success">No personal data found</span>
          {:else}
            <span class="tag attention">Personal data in the photo</span>
            <ul class="findings">
              {#each review.findings as f, i (i)}
                <li><strong>{FINDING[f.kind]}</strong> {f.description}{f.cell ? ` (${f.cell.replace('-', ' ')})` : ' (in the note)'}</li>
              {/each}
            </ul>
          {/if}
        </div>
      </div>
      {#if review.photoCheck !== 'OK'}
        <button class="btn primary" onclick={retake}>Retake photo</button>
      {/if}
      <CardForm bind:card bind:approved {blockedReason} />
      {@render warranty()}
      <button class="btn link restart" onclick={restart}>Start a new inspection</button>
    {/if}
  </section>
</div>

<style>
  .layout {
    display: grid;
    grid-template-columns: minmax(0, 7fr) minmax(360px, 5fr);
    gap: 32px;
    align-items: start;
  }
  @media (max-width: 960px) { .layout { grid-template-columns: minmax(0, 1fr); gap: 24px; } }

  .photo-pane { display: grid; gap: 12px; position: sticky; top: 24px; }
  @media (max-width: 960px) { .photo-pane { position: static; } }

  .photo { position: relative; margin: 0; border-radius: var(--r-card); overflow: hidden; background: var(--k-artBg); }
  .photo img { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: contain; }
  .grid { position: absolute; inset: 0; display: grid; grid-template: repeat(3, 1fr) / repeat(3, 1fr); }
  .grid .flagged { border: 2px solid var(--k-overlay); border-radius: var(--r-sm); background: color-mix(in srgb, var(--k-overlay) 16%, transparent); }
  .photo-actions, .row-actions { display: flex; flex-wrap: wrap; gap: 8px; }

  .drop {
    display: grid;
    justify-items: center;
    align-content: center;
    gap: 12px;
    aspect-ratio: 4 / 3;
    padding: 24px;
    border: 1px dashed var(--k-fieldBorder);
    border-radius: var(--r-card);
    background: var(--k-surface);
    text-align: center;
    cursor: pointer;
    transition: background-color var(--fast);
  }
  .drop:active, .drop.dragging { background: var(--k-surfacePressed); }
  .drop:has(input:focus-visible) { outline: 2px solid var(--k-focus); outline-offset: 2px; }
  .drop-title { font: var(--t-section); }
  .camera-btn { justify-self: start; }
  .visually-hidden { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }

  .side { display: grid; gap: 24px; padding: 24px; border-radius: var(--r-card); background: var(--k-surface); box-shadow: var(--s-card); border: 1px solid var(--k-lineSubtle); }
  .block { display: grid; gap: 8px; }
  .hint { font: var(--t-small); color: var(--k-textMuted); }
  .status { font: var(--t-section); }
  .origin { margin-bottom: -12px; }
  .num { font-variant-numeric: tabular-nums; }
  .restart, .manual-link { justify-self: start; padding-inline: 0; }

  .thumbs { display: grid; grid-template-columns: repeat(6, 1fr); gap: 8px; }
  .thumb { min-height: var(--hit); padding: 0; border: 2px solid transparent; border-radius: var(--r-sm); background: var(--k-artBg); overflow: hidden; cursor: pointer; transition: border-color var(--fast); }
  .thumb:active { border-color: var(--k-lineControl); }
  .thumb.on { border-color: var(--k-text); }
  .thumb img { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: cover; }

  .checks { display: grid; gap: 12px; }
  .check { display: grid; gap: 4px; justify-items: start; }
  .findings { margin: 0; padding-left: 16px; font: var(--t-small); color: var(--k-textSecondary); }
  .findings strong { font-weight: 600; }

  .notice { display: grid; gap: 4px; padding: 12px 16px; border-radius: var(--r-sm); }
  .notice.danger { background: var(--k-dangerBg); color: var(--k-dangerText); }
  .notice h2 { font: var(--t-section); }

  .skeleton { display: grid; gap: 8px; }
  .sk { display: block; border-radius: var(--r-sm); background: var(--k-surfacePressed); }
  .sk-line { height: 24px; width: 60%; }
  .sk-short { width: 40%; margin-bottom: 16px; }
  .sk-label { height: 12px; width: 25%; margin-top: 8px; }
  .sk-field { height: 44px; }
  .sk-block { height: 96px; margin-bottom: 8px; }

  @media (hover: hover) and (pointer: fine) {
    .drop:hover { background: var(--k-surfaceHover); }
    .thumb:hover:not(.on) { border-color: var(--k-lineControl); }
  }
  @media (prefers-reduced-motion: reduce) {
    .drop, .thumb { transition: none; }
  }
</style>
