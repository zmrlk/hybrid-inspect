<script lang="ts">
  import { onMount } from 'svelte';
  import { Badge, Banner, Button } from '../../../ui';
  import { PAYLOAD_CARD_FIELDS } from '../../../lib/privacy/payload';
  import { useApp } from '../../../app/context.svelte';
  import type { ActiveCaseDraft, SiteContact, Visit } from '../../../domain';
  import { caseForApproval, draftRevision, preparePreview, previewVersion, PrivateNoteError, type Preview } from './preview';
  import { openApprovalSession, type ApprovalSession } from './session';
  import Site from './Site.svelte';
  import './approve.css';

  const emptySite = (): SiteContact => ({
    addressLine: '', postalCode: '', city: '', contactName: null, contactPhone: null, accessNotes: null,
  });
  const labels = {
    equipment: 'Equipment', serialNumber: 'Serial number', symptom: 'Reported symptom',
    workDone: 'Work completed', nextStep: 'Next step', severity: 'Severity',
  };
  const app = useApp();
  const store = app.drafts;
  let session = $state.raw<ApprovalSession>();
  let id = '';
  let draft = $state.raw<ActiveCaseDraft | null>(null);
  let preview = $state.raw<Preview | null>(null);
  let visits = $state.raw<Visit[]>([]);
  let site = $state<SiteContact>(emptySite());
  let include = $state(false);
  let consent = $state.raw<{ version: string; at: string } | null>(null);
  let version = $state('');
  let imageUrl = $state('');
  let busy = $state(true);
  let sent = $state(false);
  let error = $state('');
  let notice = $state('');
  let fixNote = $state(false);
  let alive = true;

  const selectedSite = $derived(include ? { ...site } : null);
  const siteValid = $derived(!include || Boolean(site.addressLine.trim() && site.postalCode.trim() && site.city.trim()));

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

  async function refresh() {
    busy = true;
    consent = null;
    preview = null;
    error = '';
    fixNote = false;
    try {
      if (!id || !(draft = await store.load(id))) throw new Error('Open a captured case to review its export.');
      include = false;
      site = draft.site ? { ...draft.site } : emptySite();
      session = openApprovalSession(app);
      if (!draft.visitId || !draft.workOrderId || !draft.deviceId) {
        visits = await session.repo.list('visits', { technicianId: session.technicianId });
        if (!visits.length) throw new Error('No visit is assigned to this technician.');
        return;
      }
      visits = [];
      const [visit, order, device] = await Promise.all([
        session.repo.get('visits', draft.visitId), session.repo.get('workOrders', draft.workOrderId),
        session.repo.get('devices', draft.deviceId),
      ]);
      if (!device || !order || !visit || visit.technicianId !== session.technicianId || visit.workOrderId !== order.id || order.deviceId !== device.id || device.networkId !== order.networkId) {
        throw new Error('The visit or device does not match this technician’s assignment.');
      }
      preview = await preparePreview(draft, device.model, session.review);
    } catch (e) {
      fixNote = e instanceof PrivateNoteError;
      error = e instanceof Error ? e.message : 'The export could not be checked.';
    } finally { busy = false; }
  }

  async function selectVisit(visit: Visit) {
    if (!id || busy) return;
    busy = true;
    try {
      const order = await session!.repo.get('workOrders', visit.workOrderId);
      if (!order) throw new Error('The work order is unavailable.');
      await navigator.locks.request('capture:' + id, async () => {
        const fresh = await store.load(id);
        if (!fresh) throw new Error('The draft is unavailable.');
        await store.save({ ...fresh, visitId: visit.id, workOrderId: order.id, deviceId: order.deviceId, updatedAt: new Date().toISOString() });
      });
      await refresh();
    } catch { error = 'Could not attach the selected visit.'; }
    finally { busy = false; }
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
      if (outcome === 'sent') sent = true;
      if (outcome === 'changed') {
        notice = 'The draft changed. Review the new preview and approve it again.';
        await refresh();
      }
    } catch (e) {
      consent = null;
      error = e instanceof Error ? e.message : 'The case could not be sent. Try again.';
    } finally { busy = false; }
  }

  onMount(() => {
    id = app.activeCaseId;
    void refresh();
    return () => { alive = false; };
  });
</script>

<article class="approval">
  <header>
    <h1>Approve</h1>
    <p>Review what the service network will receive.</p>
  </header>

  {#if sent}
    <Banner kind="info" title="Export approved">The approved version is saved in this workspace. {notice}</Banner>
    <Button href="#/tech/decision" size="touch">Continue to decision</Button>
  {:else}
    {#if notice}<Banner kind="attention" title={notice} />{/if}
    {#if error}
      <Banner kind="stop" title={error} />
      {#if fixNote}<div><Button href="#/tech/capture" size="touch">Edit capture</Button></div>{/if}
    {/if}
    {#if busy && !preview}<p role="status">Checking the export on this device…</p>{/if}
    {#if visits.length && !busy && !sent}
      <section>
        <h2>Choose the visit for this case</h2>
        {#each visits as visit (visit.id)}
          <Button size="touch" onclick={() => selectVisit(visit)}>{visit.workOrderId} · {visit.plannedStart.slice(0, 10)}</Button>
        {/each}
      </section>
    {/if}
    {#if draft}
      <div class="review-grid">
        <section class="card-fields">
          <h2>Service card</h2>
          <dl>
            {#each PAYLOAD_CARD_FIELDS as key}
              <div><dt>{labels[key]}</dt><dd>{(preview?.approved.card ?? draft.card)[key] || 'Not provided'}</dd></div>
            {/each}
          </dl>
          <Button href="#/tech/check" size="touch" variant="link">Edit service card</Button>
        </section>
        {#if preview && imageUrl}
          <section class="photo">
            <h2>Masked photo</h2>
            <img src={imageUrl} alt="Final masked JPEG for the service network" />
            <div class="caption"><span>{preview.width} × {preview.height} · JPEG</span><Badge origin={preview.origin} /></div>
            <Button href="#/tech/mask" size="touch" variant="link">Edit masks</Button>
          </section>
        {/if}
      </div>
    {/if}
    {#if preview}
      <Site bind:site bind:include disabled={busy} />
      <details>
        <summary>Export details</summary>
        <dl>
          <div><dt>Version</dt><dd>{version || 'Pending'}</dd></div>
          <div><dt>JPEG SHA-256</dt><dd>{preview.approved.imageSha256}</dd></div>
          <div><dt>Case / visit / work order / device</dt><dd>{preview.caseId} / {preview.visitId} / {preview.workOrderId} / {preview.deviceId}</dd></div>
          <div><dt>Device model</dt><dd>{preview.deviceModel}</dd></div>
          <div><dt>Technician</dt><dd>{session!.technicianId}</dd></div>
          {#each Object.entries(preview.findingsByKind) as [kind, count]}
            <div><dt>{kind.replaceAll('_', ' ')} findings</dt><dd>{count}</dd></div>
          {/each}
          <div><dt>Privacy counts</dt><dd>{preview.masks} masks · {preview.keptBytes} local bytes · {preview.approved.image.size} JPEG bytes</dd></div>
        </dl>
      </details>
      <div class="approval-action">
        <label class="choice">
          <input type="checkbox" disabled={busy || !version} checked={!!consent}
            onchange={e => consent = e.currentTarget.checked ? { version, at: new Date().toISOString() } : null} />
          I approve this exact export
        </label>
        <Button variant="primary" size="touch" disabled={busy || !version || consent?.version !== version} onclick={send}>{busy ? 'Sending…' : 'Send approved case'}</Button>
      </div>
      {#if include && !siteValid}<p role="status">Enter the street address, postal code and city to share site details.</p>{/if}
    {:else if !busy && error && !fixNote}
      <div class="return-actions">
        <Button href="#/tech/capture" size="touch">Edit capture</Button>
        {#if draft}<Button href="#/tech/mask" size="touch">Check masks</Button><Button size="touch" onclick={refresh}>Refresh preview</Button>{/if}
      </div>
    {/if}
  {/if}
</article>
