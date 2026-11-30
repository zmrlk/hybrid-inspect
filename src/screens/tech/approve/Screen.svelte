<script lang="ts">
  import { strings as s, severityLabel } from './strings';
  import { onMount, untrack } from 'svelte';
  import { Badge, Banner, Button, Card, CaseCard, CheckItem, Divider, Field, Photo, Text, Thumbnail } from '../../../ui';
  import { ownCaseContext } from './ownCase';
  import { localCustomerNames } from '../customers/directory';
  import { PayloadRejectedError, PAYLOAD_CARD_FIELDS } from '../../../lib/privacy/payload';
  import { useApp } from '../../../app/context.svelte';
  import type { ActiveCaseDraft, Device, SharedCase, SiteContact, Visit } from '../../../domain';
  import type { ServiceCard } from '../../../lib/contracts';
  import { caseCode } from '../../../lib/format/caseCode';
  import { checkMaskedExport } from '../mask/exportCheck';
  import { localStatus } from '../../../lib/ai/local';
  import { caseForApproval, draftRevision, preparePreview, previewVersion, MaskReviewError, PrivateNoteError, type Preview } from './preview';
  import { openApprovalSession, type ApprovalSession } from './session';
  import Site from './Site.svelte';
  import './approve.css';

  type TextField = Exclude<(typeof PAYLOAD_CARD_FIELDS)[number], 'severity'>;
  const emptySite = (): SiteContact => ({
    addressLine: '', postalCode: '', city: '', contactName: null, contactPhone: null, accessNotes: null,
  });
  const labels: Record<TextField, string> = $derived({
    equipment: s.equipment, serialNumber: s.serial, symptom: s.symptom, workDone: s.workDone, nextStep: s.nextStep,
  });
  const shown: TextField[] = ['equipment', 'serialNumber', 'symptom', 'workDone', 'nextStep'];
  const stepNames = $derived([s.arrive, s.capture, s.check, s.leaves, s.decision, s.close]);
  const app = useApp();
  const store = app.drafts;
  let session = $state.raw<ApprovalSession>();
  let id = '';
  let orderContact = '';
  let draft = $state.raw<ActiveCaseDraft | null>(null);
  let preview = $state.raw<Preview | null>(null);
  let device = $state.raw<Pick<Device, 'id' | 'model' | 'serialNumber'> | null>(null);
  let visit = $state.raw<Visit | null>(null);
  let visits = $state.raw<Visit[]>([]);
  let site = $state<SiteContact>(emptySite());
  let include = $state(false);
  let edits = $state<Partial<Record<TextField, string>>>({});
  let consent = $state.raw<Awaited<ReturnType<typeof caseForApproval>> | null>(null);
  let receiptId = '';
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
  let fixCard = $state(false);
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
  const steps = $derived(stepNames.map((label, i) => ({ label, state: i < 3 ? 'done' as const : i === 3 ? 'current' as const : 'todo' as const })));
  const started = $derived(visit?.arrivedAt ?? visit?.plannedStart ?? draft?.startedAt);
  const time = $derived(started ? new Date(started).toTimeString().slice(0, 5) : '');
  const short = (hash: string) => hash.slice(0, 8) + '…' + hash.slice(-8);
  const size = (bytes: number) => bytes >= 1e6 ? (bytes / 1e6).toFixed(2) + ' MB' : Math.max(1, Math.round(bytes / 1e3)) + ' KB';
  const masks = (n: number) => s.maskCount(n);

  $effect(() => {
    const current = preview;
    const selected = selectedSite;
    let active = true;
    untrack(withdrawConsent);
    version = '';
    if (current && siteValid) {
      previewVersion(current, selected, session!.technicianId).then(v => { if (active) version = v; })
        .catch(() => { if (active) error = s.verifyFailed; });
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
      throw new Error(result.ok ? s.privacyRisk : s.localCheckFailed);
    }
    return navigator.locks.request('capture:' + loaded.id, async () => {
      const fresh = await store.load(loaded.id);
      if (fresh?.updatedAt !== loaded.updatedAt) throw new Error(s.draftChanged);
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
    fixCard = false;
    fixMasks = false;
    try {
      if (!id || !(draft = await store.load(id))) throw new Error(s.openCase);
      include = false;
      edits = {};
      site = draft.site ? { ...draft.site } : emptySite();
      session = openApprovalSession(app);
      const own = await ownCaseContext(app, draft);
      if (own) {
        visits = [];
        visit = null;
        orderContact = '';
        device = own.device;
      } else {
        if (!draft.visitId || !draft.workOrderId || !draft.deviceId) {
          visits = [];
          if (draft.deviceId?.startsWith('local_device_')) throw new Error(s.assignmentMismatch);
          const assigned = await session.repo.list('visits', { technicianId: session.technicianId });
          const deviceId = draft.deviceId;
          visits = deviceId ? (await Promise.all(assigned.map(async visit =>
            (await session!.repo.get('workOrders', visit.workOrderId))?.deviceId === deviceId ? visit : null
          ))).filter((visit): visit is Visit => visit !== null) : assigned;
          if (!visits.length) throw new Error(s.noVisit);
          return;
        }
        visits = [];
        const [found, order, record] = await Promise.all([
          session.repo.get('visits', draft.visitId), session.repo.get('workOrders', draft.workOrderId),
          session.repo.get('devices', draft.deviceId),
        ]);
        if (!record || !order || !found || found.technicianId !== session.technicianId || found.workOrderId !== order.id || order.deviceId !== record.id || record.networkId !== order.networkId) {
          throw new Error(s.assignmentMismatch);
        }
        orderContact = order.site?.contactName ?? '';
        visit = found;
        device = record;
      }
      withoutModel = !session.review && (await localStatus()) === 'unavailable';
      draft = await ensureMaskedExport(draft);
      if (confirmed && (!draft.maskedExport || await exportDigest(draft.maskedExport) !== confirmedExport)) confirmed = false;
      if (withoutModel && !confirmed) return;
      const names = [...await localCustomerNames(app), orderContact, ...(own?.contacts ?? [])];
      preview = await preparePreview(draft, device.model, session.review, withoutModel && confirmed, names, own?.decision ?? null, device.id);
    } catch (e) {
      fixNote = e instanceof PrivateNoteError;
      fixCard = e instanceof PayloadRejectedError && e.reason === 'contact_data';
      error = e instanceof Error ? e.message : s.checkFailed;
      if (e instanceof MaskReviewError) fixMasks = true;
    } finally {
      busy = false;
      if (preview) void observeDraft();
    }
  }

  async function selectVisit(choice: Visit) {
    if (!id || busy) return;
    busy = true;
    try {
      const order = await session!.repo.get('workOrders', choice.workOrderId);
      if (!order) throw new Error(s.orderUnavailable);
      await navigator.locks.request('capture:' + id, async () => {
        const fresh = await store.load(id);
        if (!fresh) throw new Error(s.draftUnavailable);
        if (fresh.deviceId && fresh.deviceId !== order.deviceId) throw new Error(s.assignmentMismatch);
        await store.save({ ...fresh, visitId: choice.id, workOrderId: order.id, deviceId: order.deviceId, updatedAt: new Date().toISOString() });
      });
      await refresh();
    } catch { error = s.attachFailed; }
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
      notice = s.draftChanged;
      return false;
    }
    const approved = preview?.approved.card;
    return Boolean(approved && Object.entries(typed).every(([key, text]) => (approved[key as TextField] ?? '') === text));
  }

  async function approve() {
    if (busy) return;
    if (dirty) {
      try {
        if (!(await applyEdits())) return;
      } catch {
        busy = false;
        error = s.verifyFailed;
        return;
      }
    }
    const current = preview;
    if (!current || !siteValid) return;
    busy = true;
    const selected = selectedSite;
    try {
      const approved = await caseForApproval(current, selected, session!.technicianId, new Date().toISOString());
      const fresh = await store.load(id);
      if (!fresh || await draftRevision(fresh) !== current.revision) {
        await changedDraft();
      } else if (alive && preview === current && selectedSite === selected && !dirty) {
        const token = crypto.randomUUID();
        await store.approve(id, { draft: fresh, id: token });
        if (!alive || preview !== current || selectedSite !== selected || dirty) {
          await store.withdraw(id, token);
          return;
        }
        receiptId = token;
        version = approved.sharedCase.payload.version;
        consent = approved;
      }
    } catch {
      error = s.verifyFailed;
    } finally { busy = false; }
  }

  async function changedDraft() {
    reset = true;
    notice = s.draftChanged;
    await refresh();
  }

  async function checkRevision() {
    const current = preview;
    if (!current || sent) return;
    const fresh = await store.load(id);
    const revision = fresh && await draftRevision(fresh);
    const accepted = consent;
    const revoked = accepted && !await store.isApproved(id, receiptId);
    if (alive && !busy && !sent && current === preview && (revision !== current.revision || (revoked && consent === accepted))) await changedDraft();
  }

  async function observeDraft() {
    try { await checkRevision(); }
    catch {
      withdrawConsent();
      error = s.verifyFailed;
    }
  }

  async function send() {
    const current = preview;
    const data = consent;
    if (busy || dirty || !id || !current || !data || data.sharedCase.payload.version !== version) return;
    busy = true;
    error = '';
    try {
      const outcome = await navigator.locks.request('capture:' + id, async () => {
        const fresh = await store.load(current.caseId);
        if (!fresh || await draftRevision(fresh) !== current.revision) return 'changed';
        if (!await store.isApproved(id, receiptId)) return 'changed';
        if (!alive || consent !== data || version !== data.sharedCase.payload.version) return 'cancelled';
        const own = !fresh.visitId ? await ownCaseContext(app, fresh) : null;
        if (!fresh.visitId && (!own || own.device.id !== current.deviceId || own.device.model !== current.deviceModel || JSON.stringify(own.decision) !== JSON.stringify(current.decision))) return 'changed';
        await session!.save(data, [orderContact, fresh.site?.contactName ?? '', ...(own?.contacts ?? [])]);
        try {
          const removed = await store.removeIfUnchanged(fresh);
          notice = removed ? '' : s.newerDraft;
        } catch { notice = s.removeFailed; }
        return 'sent';
      });
      if (outcome === 'sent') {
        sent = true;
        approvedCase = { record: data.sharedCase, image: current.approved.image };
      }
      if (outcome === 'changed') {
        notice = s.draftChanged;
        await refresh();
        reset = true;
      }
    } catch (e) {
      withdrawConsent();
      fixCard = e instanceof PayloadRejectedError && e.reason === 'contact_data';
      if (fixCard) preview = null;
      error = e instanceof Error ? e.message : s.sendFailed;
    } finally { busy = false; }
    if (approvedCase && !approvedCase.record.visitId) location.hash = '#/tech/messages';
    else if (approvedCase) await decide();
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
      decisionError = e instanceof Error ? e.message : s.decisionFailed;
    } finally { deciding = false; }
  }

  function withdrawConsent() {
    if (consent) void store.withdraw(id, receiptId).catch(() => { error = s.verifyFailed; });
    consent = null;
  }

  function edit(key: TextField, text: string) {
    withdrawConsent();
    edits = { ...edits, [key]: text };
    reset = true;
  }

  onMount(() => {
    id = app.activeCaseId;
    void refresh();
    const unsubscribe = store.subscribe(() => { void observeDraft(); });
    return () => { alive = false; unsubscribe(); };
  });
</script>

{#snippet serialTag()}
  {#if mismatch && device}<Button onclick={() => edit('serialNumber', device!.serialNumber)} disabled={busy}>{s.useSerial(device.serialNumber)}</Button>
  {:else}<Badge tone="success">{s.serialMatch}</Badge>{/if}
{/snippet}

<article class="approval" data-version={version}>
  <div class="top">
    <Button href="#/tech/check" variant="link" icon="back">{s.check}</Button>
    <span role="status">{#if sent || consent}<Badge tone="success">{s.approved}</Badge>
    {:else if reset}<Badge tone="attention">{s.resetApproval}</Badge>
    {:else}<Badge tone="neutral">{s.ready}</Badge>{/if}</span>
  </div>
  <h1 class="visually-hidden">{s.exportTitle}</h1>

  {#if draft}
    <CaseCard caseId={caseCode(draft)} {time} model={value('equipment') || device?.model || s.unassigned}
      serial={mismatch ? s.serialMismatch : device?.serialNumber ?? draft.card.serialNumber ?? ''} {steps} />
  {/if}

  {#if sent}
    <Banner kind="info" title={s.approvedTitle}>{notice}</Banner>
    {#if decisionError}
      <Banner kind="stop" title={decisionError} />
      <Button variant="primary" size="touch" block disabled={deciding} onclick={decide}>{s.retryDecision}</Button>
    {:else if deciding}
      <span role="status"><Text variant="caption" tone="muted">{s.deciding}</Text></span>
    {:else}
      <Button href="#/tech/decision" variant="primary" size="touch" block>{s.getDecision}</Button>
    {/if}
  {:else}
    {#if notice}<Banner kind="attention" title={notice} />{/if}
    {#if error}
      <Banner kind="stop" title={error} />
      <div class="return-actions">
        {#if fixNote}<Button href="#/tech/capture" size="touch">{s.editCapture}</Button>{/if}
        {#if fixCard}<Button href="#/tech/check" size="touch">{s.editCard}</Button>{/if}
        {#if fixMasks}<Button href="#/tech/mask" size="touch">{s.editMasks}</Button>{/if}
        {#if !fixNote && !fixCard && draft}<Button size="touch" variant="link" onclick={refresh}>{s.retry}</Button>{/if}
      </div>
    {/if}
    {#if busy && !preview}<span role="status"><Text variant="caption" tone="muted">{s.checking}</Text></span>{/if}
    {#if visits.length && !busy}
      <section class="visits" aria-label={s.chooseVisit}>
        {#each visits as choice (choice.id)}
          <Button size="touch" block onclick={() => selectVisit(choice)}>{choice.workOrderId} · {choice.plannedStart.slice(11, 16)}</Button>
        {/each}
      </section>
    {/if}
    {#if withoutModel && !confirmed && draft?.maskedExport && !busy && !error}
      <Card label={s.maskCheck}>
        <div class="zone">
          <Banner kind="no-model" title={s.noModel}>{s.manualCheckHint}</Banner>
          {#if maskedUrl}<Photo fit="contain" src={maskedUrl} alt={s.confirmAlt} />{/if}
          <CheckItem label={s.confirmMasks} checked={confirmed} onchange={confirmMasks} />
          <Button href="#/tech/mask" variant="link" size="touch">{s.editMasks}</Button>
        </div>
      </Card>
    {/if}
    {#if preview && card}
      <Card padding="none" label={s.exportTitle}>
        <div class="zone">
          <Text variant="eyebrow">{s.localTitle}</Text>
          <div class="chips">
            <Badge tone="solid">{s.rawSize(size(preview.keptBytes))}</Badge>
            {#if !include && (site.contactName || site.contactPhone)}
              <Badge tone="solid">{[site.contactName, site.contactPhone].filter(Boolean).join(' · ')}</Badge>
            {/if}
            <Badge tone="solid">{masks(preview.masks)}</Badge>
          </div>
        </div>
        <Divider>{s.sharedSize(size(preview.approved.image.size))}</Divider>
        <div class="zone">
          {#if imageUrl}<Photo fit="contain" src={imageUrl} alt={s.exportAlt} />{/if}
          <Button variant="content" size="touch" href="#/tech/mask" aria-label={s.editMasks}>
            <span class="what"><Text as="strong" variant="bodyStrong">{s.maskedCount(masks(preview.masks))}</Text>
              {#if preview.approved.privacyCheck === 'technician_confirmed'}<Text variant="caption" tone="muted">{s.confirmedHint}</Text>{/if}
              <span title={preview.approved.imageSha256}><Text variant="caption" tone="muted" mono>{short(preview.approved.imageSha256)}</Text></span>
              <span class="visually-hidden">{preview.approved.imageSha256}</span></span>
          </Button>
          {#each shown as key (key)}
            {#if key === 'equipment' || key === 'serialNumber' || key === 'symptom' || value(key)}
              <Field inline label={key === 'serialNumber' && mismatch ? s.mismatchLabel(labels[key], device!.serialNumber) : labels[key]}
                value={value(key)} multiline={key !== 'serialNumber'} mono={key === 'serialNumber'}
                trailing={key === 'serialNumber' && device ? serialTag : undefined}
                disabled={busy} oninput={e => edit(key, (e.target as HTMLInputElement).value)} />
            {/if}
          {/each}
          {#if card.severity}<div class="severity"><Text variant="caption" tone="muted">{s.severity}</Text><Text variant="caption"><strong>{severityLabel(card.severity)}</strong></Text></div>{/if}
          {#if preview.decision}<Banner kind="attention" title={preview.decision.summary} />{/if}
          {#if preview.visitId}<CheckItem label={s.shareAddress} detail={[site.addressLine, site.city].filter(Boolean).join(', ') || s.hidden} checked={include} disabled={busy} onchange={checked => { include = checked; reset = true; }} />
          {#if include}<Site bind:site disabled={busy} />{/if}{/if}
        </div>
      </Card>
      {#if include && !siteValid}<span role="status"><Text variant="caption" tone="muted">{s.addressRequired}</Text></span>{/if}
      {#if consent}<details><summary>{s.sharedRecord}</summary><pre>{JSON.stringify(consent.sharedCase, null, 2)}</pre></details>{/if}
      <div class="action">
        <Button variant="primary" size="touch" block disabled={busy || Boolean(consent) || (!dirty && !version) || !siteValid} onclick={approve}>
          {reset ? s.reapprove : s.approve}
        </Button>
        <Button variant="primary" size="touch" block disabled={busy || !consent} onclick={send}>{s.send}</Button>
      </div>
    {/if}
  {/if}
</article>
