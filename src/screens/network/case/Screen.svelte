<script lang="ts">
  import { useApp } from '../../../app/context.svelte';
  import { caseCode } from '../../../lib/format/caseCode';
  import { Badge, Button, Card, Field, Timeline } from '../../../ui';
  import { openNetworkCase } from './networkCase';
  import { formatBytes, keptOnPhone, outcome, received, shortHash, timeline, clock } from './caseView';

  const app = useApp();
  let review = $state<ReturnType<typeof openNetworkCase>>();
  const image = $derived($review?.image);
  let photo = $state('');

  $effect(() => {
    const current = openNetworkCase(app);
    review = current;
    return () => current.dispose();
  });

  $effect(() => {
    const url = image ? URL.createObjectURL(new Blob([new Uint8Array(image.jpeg)], { type: 'image/jpeg' })) : '';
    photo = url;
    return () => { if (url) URL.revokeObjectURL(url); };
  });

  const canSend = $derived(app.session.can('message.send') && Boolean($review?.threadReady));
  const sending = $derived($review?.reply === 'sending');

  function type(event: Event) {
    const text = (event.currentTarget as HTMLTextAreaElement).value;
    // A manual draft opens synchronously, so the first keystroke is kept.
    if ($review?.reply === 'closed') review?.start();
    review?.edit(text);
  }
</script>

{#if !$review || $review.status === 'loading'}
  <p role="status">Opening case…</p>
{:else if !$review.shared}
  <h1>Case unavailable</h1>
  <Button variant="link" href="#/network/queue" icon="back">Queue</Button>
{:else}
  {@const shared = $review.shared}
  {@const card = shared.payload.card}
  {@const site = shared.payload.site}
  {@const model = card.equipment || shared.payload.device.model || 'Approved case'}
  {@const serial = shared.payload.device.serialNumber || card.serialNumber}
  {@const result = outcome(shared)}
  {@const tech = $review.technician}
  {@const code = caseCode(shared)}
  <header class="top">
    <div class="title">
      <Button variant="link" href="#/network/queue" icon="back">Queue</Button>
      <h1>{code} · {model}</h1>
      {#if serial}<Badge tone="neutral"><span class="mono">{serial}</span></Badge>{/if}
      {#if result}<Badge tone={result.tone}>{result.label}</Badge>{/if}
    </div>
    {#if canSend}
      <Button variant="primary" disabled={$review.reply !== 'editing' || !$review.text.trim()} onclick={() => review?.approve()}>Send reply →</Button>
    {/if}
  </header>

  <div class="split">
    <Card label="Approved export">
      <div class="stack">
        <div class="row">
          <h2>Approved export ({formatBytes(shared.privacyStats.bytesSent)})</h2>
          <span class="mono muted">{shortHash(shared.payload.imageSha256)}</span>
        </div>
        <div class="export">
          {#if photo}<div class="photo"><img src={photo} alt="Masked case evidence" /></div>{/if}
          <dl class="facts">
            {#if !photo}<div><dt class="visually-hidden">Photo</dt><dd class="muted">No photo shared</dd></div>{/if}
            <div><dt class="visually-hidden">Device</dt><dd><strong>{model}</strong>{#if serial} · <span class="mono">{serial}</span>{/if}
              <Button variant="link" href="#/network/devices">History →</Button></dd></div>
            {#if card.symptom}<div><dt>Symptom:</dt> <dd>{card.symptom}</dd></div>{/if}
            {#if card.workDone}<div><dt>Work done:</dt> <dd>{card.workDone}</dd></div>{/if}
            {#if site}
              <div><dt>Site:</dt> <dd>{[site.addressLine, [site.postalCode, site.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')}</dd></div>
              {#if site.contactName || site.contactPhone}<div><dt>Contact (shared by technician):</dt> <dd>{[site.contactName, site.contactPhone].filter(Boolean).join(' · ')}</dd></div>{/if}
              {#if site.accessNotes}<div><dt>Access:</dt> <dd>{site.accessNotes}</dd></div>{/if}
            {/if}
            {#if $review.warrantyUntil}<div><dt>Warranty:</dt> <dd>Valid until {new Date($review.warrantyUntil).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</dd></div>{/if}
          </dl>
        </div>
        <Card tone="inset">
          <p class="small"><strong>Received ({formatBytes(shared.privacyStats.bytesSent)}):</strong> {received(shared)}</p>
          <p class="small"><strong>Stays on phone ({formatBytes(shared.privacyStats.bytesKeptOnDevice)}):</strong> {keptOnPhone(shared)}</p>
        </Card>
        <Card tone="inset">
          <div class="stack">
            <h2>Case activity ({code})</h2>
            <Timeline events={timeline(shared, tech, $review.procedure)} />
          </div>
        </Card>
      </div>
    </Card>

    <Card label="Thread">
      <div class="stack">
        <div class="row">
          <h2>Thread · {tech ?? 'Technician'} ({code})</h2>
          {#if $review.reply === 'editing' || $review.reply === 'sending'}<Badge origin={$review.origin} />{/if}
        </div>
        {#if !$review.threadReady}<p role="status">Loading conversation…</p>
        {:else}
          <ol class="stack" aria-label="Conversation">
            {#each $review.messages as message (message.id)}
              <li><Card tone="inset">{message.from.id === shared.technicianId ? (tech ?? 'Technician') : 'Network'} ({clock(message.at)}): {message.text}</Card></li>
            {/each}
          </ol>
        {/if}
        {#each shared.decision?.partsAvailability ?? [] as part (part.partNumber)}
          <Card tone="inset">
            <div class="row small">
              <span><strong>Part:</strong> {part.name} (<span class="mono">{part.partNumber}</span>)</span>
              <Badge tone={part.inVan > 0 ? 'success' : 'attention'}>Van: {part.inVan} · Wh: {part.inWarehouse}</Badge>
            </div>
          </Card>
        {/each}
        {#if canSend}
          <div class="composer">
            <div class="grow"><Field multiline label="Reply to {tech ?? 'technician'} ({code})" value={$review.text}
              disabled={sending || $review.reply === 'generating'} oninput={type}
              error={$review.reply === 'editing' ? $review.notice || undefined : undefined} /></div>
            {#if $review.reply === 'closed'}<Button variant="secondary" onclick={() => review?.start(true)}>Suggest reply</Button>{/if}
          </div>
          <div class="row">
            {#if $review.reply !== 'closed'}
              <Button variant="link" disabled={sending} onclick={() => review?.cancel()}>Cancel</Button>
            {/if}
            {#if $review.reply === 'generating'}<span role="status">Preparing draft…</span>{/if}
            {#if $review.notice && $review.reply !== 'editing'}<span role="status" class="small">{$review.notice}</span>{/if}
          </div>
        {/if}
      </div>
    </Card>
  </div>
{/if}

<style>
  .top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--rb-s-3); margin-bottom: var(--rb-s-5); }
  .title { display: flex; flex-wrap: wrap; align-items: center; gap: var(--rb-s-3); min-width: 0; }
  h1 { margin: 0; font: var(--rb-t-title); overflow-wrap: anywhere; }
  h2 { margin: 0; font: var(--rb-t-caption); color: var(--rb-ink-muted); text-transform: uppercase; letter-spacing: 0.04em; }
  .split { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 0.75fr); gap: var(--rb-s-5); align-items: start; }
  .stack { display: grid; gap: var(--rb-s-3); margin: 0; padding: 0; list-style: none; }
  .row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--rb-s-2); }
  .export { display: flex; flex-wrap: wrap; gap: var(--rb-s-4); align-items: flex-start; }
  .photo { flex: none; display: grid; place-items: center; width: 260px; aspect-ratio: 3 / 2; border-radius: var(--rb-r-md); overflow: hidden; background: var(--rb-surface-strong); }
  .photo img { width: 100%; height: 100%; object-fit: cover; }
  .composer { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--rb-s-3); }
  .grow { flex: 1 1 240px; min-width: 0; }
  .facts { flex: 1; min-width: 0; display: grid; gap: var(--rb-s-2); margin: 0; overflow-wrap: anywhere; }
  .facts dt { display: inline; color: var(--rb-ink-muted); }
  .facts dd { display: inline; margin: 0; }
  .small { margin: 0; font: var(--rb-t-caption); }
  .mono { font-family: var(--rb-font-mono); font-variant-numeric: tabular-nums; }
  .muted { color: var(--rb-ink-muted); }
  .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  @media (max-width: 1100px) { .split { grid-template-columns: minmax(0, 1fr); } }
  @media (max-width: 760px) { .photo { width: 100%; } }
</style>
