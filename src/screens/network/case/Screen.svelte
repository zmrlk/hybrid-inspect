<script lang="ts">
  import { useApp } from '../../../app/context.svelte';
  import { caseCode } from '../../../lib/format/caseCode';
  import { Badge, Button, Card, Field, NumberSafeText, Photo, Text, Timeline } from '../../../ui';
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
  <Text as="p" variant="body"><span role="status">Opening case…</span></Text>
{:else if !$review.shared}
  <Text as="h1" variant="title">Case unavailable</Text>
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
  {@const facts = [
    ['Symptom:', card.symptom],
    ['Work done:', card.workDone],
    ['Site:', site && [site.addressLine, [site.postalCode, site.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')],
    ['Contact (shared by technician):', site && [site.contactName, site.contactPhone].filter(Boolean).join(' · ')],
    ['Access:', site?.accessNotes],
    ['Warranty:', $review.warrantyUntil && 'Valid until ' + new Date($review.warrantyUntil).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })],
  ].filter(([, value]) => value)}
  <header class="top">
    <div class="title">
      <Button variant="link" href="#/network/queue" icon="back">Queue</Button>
      <Text as="h1" variant="title">{code} · {model}</Text>
      {#if serial}<Badge tone="neutral" mono>{serial}</Badge>{/if}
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
          <Text as="h2" variant="eyebrow">Approved export ({formatBytes(shared.privacyStats.bytesSent)})</Text>
          <Text variant="caption" tone="muted" mono>{shortHash(shared.payload.imageSha256)}</Text>
        </div>
        <div class="export">
          {#if photo}<Photo src={photo} alt="Masked case evidence" width={260} />{/if}
          <div class="facts">
            {#if !photo}<Text as="p" variant="body" tone="muted">No photo shared</Text>{/if}
            <Text as="p" variant="body"><strong>{model}</strong>{#if serial} · <Text mono variant="body"><NumberSafeText text={serial} /></Text>{/if}
              <Button variant="link" href="#/network/devices">History →</Button></Text>
            {#each facts as [label, value] (label)}
              <Text as="p" variant="body"><Text variant="body" tone="muted">{label}</Text> {value}</Text>
            {/each}
          </div>
        </div>
        <Card tone="inset">
          <Text as="p" variant="caption"><strong>Received ({formatBytes(shared.privacyStats.bytesSent)}):</strong> {received(shared)}</Text>
          <Text as="p" variant="caption"><strong>Stays on phone ({formatBytes(shared.privacyStats.bytesKeptOnDevice)}):</strong> {keptOnPhone(shared)}</Text>
        </Card>
        <Card tone="inset">
          <div class="stack">
            <Text as="h2" variant="eyebrow">Case activity ({code})</Text>
            <Timeline events={timeline(shared, tech, $review.procedure)} />
          </div>
        </Card>
      </div>
    </Card>

    <Card label="Thread">
      <div class="stack">
        <div class="row">
          <Text as="h2" variant="eyebrow">Thread · {tech ?? 'Technician'} ({code})</Text>
          {#if $review.reply === 'editing' || $review.reply === 'sending'}<Badge origin={$review.origin} />{/if}
        </div>
        {#if !$review.threadReady}<Text as="p" variant="body"><span role="status">Loading conversation…</span></Text>
        {:else}
          <ol class="stack" aria-label="Conversation">
            {#each $review.messages as message (message.id)}
              <li><Card tone="inset"><Text as="p" variant="body">{message.from.id === shared.technicianId ? (tech ?? 'Technician') : 'Network'} ({clock(message.at)}): <NumberSafeText text={message.text} /></Text></Card></li>
            {/each}
          </ol>
        {/if}
        {#each shared.decision?.partsAvailability ?? [] as part (part.partNumber)}
          <Card tone="inset">
            <div class="row">
              <Text variant="caption"><strong>Part:</strong> {part.name} (<Text variant="caption" mono><NumberSafeText text={part.partNumber} /></Text>)</Text>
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
            {#if $review.reply === 'generating'}<Text variant="caption"><span role="status">Preparing draft…</span></Text>{/if}
            {#if $review.notice && $review.reply !== 'editing'}<Text variant="caption"><span role="status">{$review.notice}</span></Text>{/if}
          </div>
        {/if}
      </div>
    </Card>
  </div>
{/if}

<style>
  .top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--rb-s-3); margin-bottom: var(--rb-s-5); }
  .title { display: flex; flex-wrap: wrap; align-items: center; gap: var(--rb-s-3); min-width: 0; }
  .split { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 0.75fr); gap: var(--rb-s-5); align-items: start; }
  .stack { display: grid; gap: var(--rb-s-3); margin: 0; padding: 0; list-style: none; }
  .row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--rb-s-2); }
  .export { display: flex; flex-wrap: wrap; gap: var(--rb-s-4); align-items: flex-start; }
  .facts { flex: 1 1 280px; min-width: 0; display: grid; gap: var(--rb-s-2); }
  .composer { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--rb-s-3); }
  .grow { flex: 1 1 240px; min-width: 0; }
  @media (max-width: 1100px) { .split { grid-template-columns: minmax(0, 1fr); } }
</style>
