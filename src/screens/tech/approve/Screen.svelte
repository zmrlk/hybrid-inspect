<script lang="ts">
  import { onMount } from 'svelte';
  import { Badge, Banner, Button, Card, CaseCard, CheckItem, Divider, Field, Photo, Text, Thumbnail } from '../../../ui';
  import { PAYLOAD_CARD_FIELDS } from '../../../lib/privacy/payload';
  import { useApp } from '../../../app/context.svelte';
  import type { ActiveCaseDraft, Device, SharedCase, SiteContact, Visit } from '../../../domain';
  import type { ServiceCard } from '../../../lib/contracts';
  import { caseCode } from '../../../lib/format/caseCode';
  import { checkMaskedExport } from '../mask/exportCheck';
  import { localStatus } from '../../../lib/ai/local';
  import { caseForApproval, draftRevision, preparePreview, previewVersion, PrivateNoteError, type Preview } from './preview';
  import { openApprovalSession, type ApprovalSession } from './session';
  import Site from './Site.svelte';
  import './approve.css';

  type TextField = Exclude<(typeof PAYLOAD_CARD_FIELDS)[number], 'severity'>;
  const emptySite = (): SiteContact => ({
    addressLine: '', postalCode: '', city: '', contactName: null, contactPhone: null, accessNotes: null,
  });
  const labels: Record<TextField, string> = {
    equipment: 'Model', serialNumber: 'Serial', symptom: 'Symptom', workDone: 'Work done', nextStep: 'Next step',
  };
  const shown: TextField[] = ['equipment', 'serialNumber', 'symptom', 'workDone', 'nextStep'];
  const stepNames = ['Arrive', 'Capture', 'Check', 'Leaves', 'Decision', 'Close'];
  const app = useApp();
  const store = app.drafts;
  let session = $state.raw<ApprovalSession>();
  let id = '';
  let draft = $state.raw<ActiveCaseDraft | null>(null);
  let preview = $state.raw<Preview | null>(null);
  let device = $state.raw<Device | null>(null);
  let visit = $state.raw<Visit | null>(null);
  let visits = $state.raw<Visit[]>([]);
  let site = $state<SiteContact>(emptySite());
  let include = $state(false);
  let edits = $state<Partial<Record<TextField, string>>>({});
  let consent = $state.raw<{ version: string; at: string } | null>(null);
  let version = $state('');
  let imageUrl = $state('');
  let busy = $state(true);
  let sent = $state(false);
  let deciding = $state(false);
  let decisionError = $state('');
  let approvedCase = $state.raw<{ record: SharedCase; image: Blob } | null>(null);
  let reset = $state(false);
  let error = $state('');
  let notice = $state('');
  let fixNote = $state(false);
  let fixMasks = $state(false);
  // No on-device model: code checks the export and the technician confirms the masks before the preview.
  let withoutModel = $state(false);
  let confirmed = $state(false);
  // SHA-256 of the export the technician looked at; any other export needs a new confirmation.
  let confirmedExport = '';
  let maskedUrl = $state('');
  let alive = true;

  $effect(() => {
    const exported = withoutModel && !confirmed ? draft?.maskedExport : null;
    if (!exported) { maskedUrl = ''; return; }
    const url = URL.createObjectURL(exported);
    maskedUrl = url;
    return () => URL.revokeObjectURL(url);
  });

  async function exportDigest(image: Blob) {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await image.arrayBuffer()));
    return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  async function confirmMasks(checked: boolean) {
    const shown = draft?.maskedExport;
    confirmedExport = checked && shown ? await exportDigest(shown) : '';
    confirmed = checked && Boolean(shown);
    if (confirmed) void refresh();
  }

  const selectedSite = $derived(include ? { ...site } : null);
  const siteValid = $derived(!include || Boolean(site.addressLine.trim() && site.postalCode.trim() && site.city.trim()));
  const card = $derived<ServiceCard | null>(preview?.approved.card ?? draft?.card ?? null);
  const dirty = $derived(Object.keys(edits).length > 0);
  const value = (key: TextField) => edits[key] ?? card?.[key] ?? '';
  const serial = $derived(value('serialNumber'));
  const mismatch = $derived(Boolean(device && serial && serial !== device.serialNumber));
  const steps = stepNames.map((label, i) => ({ label, state: i < 3 ? 'done' as const : i === 3 ? 'current' as const : 'todo' as const }));
  const started = $derived(visit?.arrivedAt ?? visit?.plannedStart ?? draft?.startedAt);
  const time = $derived(started ? new Date(started).toTimeString().slice(0, 5) : '');
  const short = (hash: string) => hash.slice(0, 8) + '…' + hash.slice(-8);
  const size = (bytes: number) => bytes >= 1e6 ? (bytes / 1e6).toFixed(2) + ' MB' : Math.max(1, Math.round(bytes / 1e3)) + ' KB';
  const masks = (n: number) => n + ' mask(s)';

  $effect(() => {
    const current = preview;
    const selected = selectedSite;
    let active = true;
    consent = null;
    version = '';
    if (current && siteValid) {
      previewVersion(current, selected, session!.technicianId).then(v => { if (active) version = v; })
        .catch(() => { if (active) error = 'Could not verify this preview.'; });
    }
    return () => { active = false; };
  });

  $effect(() => {
    const url = preview && URL.createObjectURL(preview.approved.image);
    imageUrl = url ?? '';
    return () => { if (url) URL.revokeObjectURL(url); };
  });

  /** A draft that has masks but no checked export yet gets the same on-device check as the mask editor. */
  async function ensureMaskedExport(loaded: ActiveCaseDraft): Promise<ActiveCaseDraft> {
    if (loaded.maskedExport || !loaded.rawPhoto || loaded.review?.photoCheck !== 'OK') return loaded;
    const { image, result, blocked } = await checkMaskedExport(loaded, session!.review, withoutModel);
    if (!result.ok || blocked) {
      fixMasks = true;
      throw new Error(result.ok ? 'Personal details may remain. Edit the masks.' : 'On-device check failed. Retry when the local model is available.');
    }
    return navigator.locks.request('capture:' + loaded.id, async () => {
      const fresh = await store.load(loaded.id);
      if (fresh?.updatedAt !== loaded.updatedAt) throw new Error('The draft changed. Review the new preview and approve it again.');
      const next = { ...fresh, maskedExport: image, updatedAt: new Date().toISOString() };
      await store.save(next);
      return next;
    });
  }

  async function refresh() {
    busy = true;
    consent = null;
    preview = null;
    error = '';
    fixNote = false;
    fixMasks = false;
    try {
      if (!id || !(draft = await store.load(id))) throw new Error('Open a captured case to review its export.');
      include = false;
      edits = {};
      site = draft.site ? { ...draft.site } : emptySite();
      session = openApprovalSession(app);
      if (!draft.visitId || !draft.workOrderId || !draft.deviceId) {
        visits = await session.repo.list('visits', { technicianId: session.technicianId });
        if (!visits.length) throw new Error('No visit is assigned to this technician.');
        return;
      }
      visits = [];
      const [found, order, record] = await Promise.all([
        session.repo.get('visits', draft.visitId), session.repo.get('workOrders', draft.workOrderId),
        session.repo.get('devices', draft.deviceId),
      ]);
      if (!record || !order || !found || found.technicianId !== session.technicianId || found.workOrderId !== order.id || order.deviceId !== record.id || record.networkId !== order.networkId) {
        throw new Error('The visit or device does not match this technician’s assignment.');
      }
      visit = found;
      device = record;
      withoutModel = !session.review && (await localStatus()) === 'unavailable';
      draft = await ensureMaskedExport(draft);
      if (confirmed && (!draft.maskedExport || await exportDigest(draft.maskedExport) !== confirmedExport)) confirmed = false;
      if (withoutModel && !confirmed) return;
      preview = await preparePreview(draft, record.model, session.review, withoutModel && confirmed);
    } catch (e) {
      fixNote = e instanceof PrivateNoteError;
      error = e instanceof Error ? e.message : 'The export could not be checked.';
      if (/masked photo|masks/i.test(error)) fixMasks = true;
    } finally { busy = false; }
  }

  async function selectVisit(choice: Visit) {
    if (!id || busy) return;
    busy = true;
    try {
      const order = await session!.repo.get('workOrders', choice.workOrderId);
      if (!order) throw new Error('The work order is unavailable.');
      await navigator.locks.request('capture:' + id, async () => {
        const fresh = await store.load(id);
        if (!fresh) throw new Error('The draft is unavailable.');
        await store.save({ ...fresh, visitId: choice.id, workOrderId: order.id, deviceId: order.deviceId, updatedAt: new Date().toISOString() });
      });
      await refresh();
    } catch { error = 'Could not attach the selected visit.'; }
    finally { busy = false; }
  }

  /** Writes inline edits into the draft. The new preview is approved only if it shows exactly the typed values. */
  async function applyEdits(): Promise<boolean> {
    const current = preview;
    const typed = { ...edits };
    if (!current) return false;
    busy = true;
    const outcome = await navigator.locks.request('capture:' + id, async () => {
      const fresh = await store.load(current.caseId);
      if (!fresh || await draftRevision(fresh) !== current.revision) return 'changed';
      const next = { ...fresh, card: { ...fresh.card, ...typed }, updatedAt: new Date().toISOString() };
      await store.save(next);
      return 'saved';
    });
    const keepSite = include;
    const keptSite = { ...site };
    await refresh();
    include = keepSite;
    site = keptSite;
    reset = true;
    if (outcome === 'changed') {
      notice = 'The draft changed. Review the new preview and approve it again.';
      return false;
    }
    const approved = preview?.approved.card;
    return Boolean(approved && Object.entries(typed).every(([key, text]) => (approved[key as TextField] ?? '') === text));
  }

  async function approve() {
    if (busy) return;
    if (dirty && !(await applyEdits())) return;
    const current = preview;
    if (!current || !siteValid) return;
    const exact = await previewVersion(current, selectedSite, session!.technicianId);
    if (preview !== current) return;
    version = exact;
    consent = { version: exact, at: new Date().toISOString() };
    await send();
  }

  async function send() {
    const current = preview;
    const accepted = consent;
    if (busy || !id || !current || !accepted || accepted.version !== version) return;
    busy = true;
    error = '';
    const selected = selectedSite;
    try {
      const data = await caseForApproval(current, selected, session!.technicianId, accepted.at);
      const outcome = await navigator.locks.request('capture:' + id, async () => {
        const fresh = await store.load(current.caseId);
        if (!fresh || await draftRevision(fresh) !== current.revision) return 'changed';
        if (!alive || consent !== accepted || version !== data.sharedCase.payload.version) return 'cancelled';
        await session!.save(data);
        try {
          const removed = await store.removeIfUnchanged(fresh);
          notice = removed ? '' : 'A newer draft is still on this device.';
        } catch { notice = 'The local draft could not be removed.'; }
        return 'sent';
      });
      if (outcome === 'sent') {
        sent = true;
        approvedCase = { record: data.sharedCase, image: current.approved.image };
      }
      if (outcome === 'changed') {
        notice = 'The draft changed. Review the new preview and approve it again.';
        await refresh();
        reset = true;
      }
    } catch (e) {
      consent = null;
      error = e instanceof Error ? e.message : 'The case could not be sent. Try again.';
    } finally { busy = false; }
    if (approvedCase) await decide();
  }

  /** The gateway gets the approved case only; a failure leaves the shared case without a decision and offers a retry. */
  async function decide() {
    const approved = approvedCase;
    if (!approved || deciding) return;
    deciding = true;
    decisionError = '';
    try {
      await session!.decide(approved.record, approved.image);
      if (alive) location.hash = '#/tech/decision';
    } catch (e) {
      decisionError = e instanceof Error ? e.message : 'The decision could not be made. Try again.';
    } finally { deciding = false; }
  }

  function edit(key: TextField, text: string) {
    edits = { ...edits, [key]: text };
    reset = true;
  }

  onMount(() => {
    id = app.activeCaseId;
    void refresh();
    return () => { alive = false; };
  });
</script>

{#snippet serialTag()}
  {#if mismatch && device}<Button onclick={() => edit('serialNumber', device!.serialNumber)} disabled={busy}>Use {device.serialNumber}</Button>
  {:else}<Badge tone="success">Match</Badge>{/if}
{/snippet}

<article class="approval" data-version={version}>
  <div class="top">
    <Button href="#/tech/check" variant="link" icon="back">Check</Button>
    {#if sent}<Badge tone="success">Approved</Badge>
    {:else if reset}<Badge tone="attention">Approval reset</Badge>
    {:else}<Badge tone="neutral">Ready to send</Badge>{/if}
  </div>
  <h1 class="visually-hidden">What leaves</h1>

  {#if draft}
    <CaseCard caseId={caseCode(draft)} {time} model={value('equipment') || device?.model || 'Unassigned device'}
      serial={mismatch ? 'S/N MISMATCH' : device?.serialNumber ?? draft.card.serialNumber ?? ''} {steps} />
  {/if}

  {#if sent}
    <Banner kind="info" title="Export approved">{notice}</Banner>
    {#if decisionError}
      <Banner kind="stop" title={decisionError} />
      <Button variant="primary" size="touch" block disabled={deciding} onclick={decide}>Retry decision</Button>
    {:else if deciding}
      <span role="status"><Text variant="caption" tone="muted">Getting decision…</Text></span>
    {:else}
      <Button href="#/tech/decision" variant="primary" size="touch" block>Get decision</Button>
    {/if}
  {:else}
    {#if notice}<Banner kind="attention" title={notice} />{/if}
    {#if error}
      <Banner kind="stop" title={error} />
      <div class="return-actions">
        {#if fixNote}<Button href="#/tech/capture" size="touch">Edit capture</Button>{/if}
        {#if fixMasks}<Button href="#/tech/mask" size="touch">Edit masks</Button>{/if}
        {#if !fixNote && draft}<Button size="touch" variant="link" onclick={refresh}>Retry</Button>{/if}
      </div>
    {/if}
    {#if busy && !preview}<span role="status"><Text variant="caption" tone="muted">Checking on this device…</Text></span>{/if}
    {#if visits.length && !busy}
      <section class="visits" aria-label="Choose the visit">
        {#each visits as choice (choice.id)}
          <Button size="touch" block onclick={() => selectVisit(choice)}>{choice.workOrderId} · {choice.plannedStart.slice(11, 16)}</Button>
        {/each}
      </section>
    {/if}
    {#if withoutModel && !confirmed && draft?.maskedExport && !busy && !error}
      <Card label="Masks checked without on-device model">
        <div class="zone">
          <Banner kind="no-model" title="No on-device model on this device">Only code has checked this export: masks applied and the JPEG re-encoded without photo metadata. Look at every part of the photo before you confirm.</Banner>
          {#if maskedUrl}<Photo fit="contain" src={maskedUrl} alt="Masked JPEG to confirm" />{/if}
          <CheckItem label="I checked the masked photo: the masks cover all personal data" checked={confirmed} onchange={confirmMasks} />
          <Button href="#/tech/mask" variant="link" size="touch">Edit masks</Button>
        </div>
      </Card>
    {/if}
    {#if preview && card}
      <Card padding="none" label="What leaves">
        <div class="zone">
          <Text variant="eyebrow">Stays on phone</Text>
          <div class="chips">
            <Badge tone="solid">Raw {size(preview.keptBytes)}</Badge>
            {#if !include && (site.contactName || site.contactPhone)}
              <Badge tone="solid">{[site.contactName, site.contactPhone].filter(Boolean).join(' · ')}</Badge>
            {/if}
            <Badge tone="solid">{masks(preview.masks)}</Badge>
          </div>
        </div>
        <Divider>Leaves to network · {size(preview.approved.image.size)}</Divider>
        <div class="zone">
          <Button variant="content" size="touch" href="#/tech/mask" aria-label="Edit masks">
            <Thumbnail src={imageUrl} alt="Masked JPEG for the service network" />
            <span class="what"><Text as="strong" variant="bodyStrong">Masked JPEG · {masks(preview.masks)}</Text>
              {#if preview.approved.privacyCheck === 'technician_confirmed'}<Text variant="caption" tone="muted">Checked without on-device model · confirmed by you</Text>{/if}
              <span title={preview.approved.imageSha256}><Text variant="caption" tone="muted" mono>{short(preview.approved.imageSha256)}</Text></span>
              <span class="visually-hidden">{preview.approved.imageSha256}</span></span>
          </Button>
          {#each shown as key (key)}
            {#if key === 'equipment' || key === 'serialNumber' || key === 'symptom' || value(key)}
              <Field inline label={key === 'serialNumber' && mismatch ? labels[key] + ' · Mismatch (' + device!.serialNumber + ')' : labels[key]}
                value={value(key)} multiline={key !== 'serialNumber'} mono={key === 'serialNumber'}
                trailing={key === 'serialNumber' && device ? serialTag : undefined}
                disabled={busy} oninput={e => edit(key, (e.target as HTMLInputElement).value)} />
            {/if}
          {/each}
          {#if card.severity}<div class="severity"><Text variant="caption" tone="muted">Severity</Text><Text variant="caption"><strong>{card.severity}</strong></Text></div>{/if}
          <CheckItem label="Share site address" detail={[site.addressLine, site.city].filter(Boolean).join(', ') || 'Hidden'} checked={include} disabled={busy} onchange={checked => { include = checked; reset = true; }} />
          {#if include}<Site bind:site disabled={busy} />{/if}
        </div>
      </Card>
      {#if include && !siteValid}<span role="status"><Text variant="caption" tone="muted">Enter the street address, postal code and city.</Text></span>{/if}
      <div class="action">
        <Button variant="primary" size="touch" block disabled={busy || (!dirty && !version) || !siteValid} onclick={approve}>
          {busy && preview ? 'Sending…' : reset ? 'Re-approve & get decision' : 'Approve & get decision'}
        </Button>
      </div>
    {/if}
  {/if}
</article>
