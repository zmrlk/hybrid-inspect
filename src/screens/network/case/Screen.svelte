<script lang="ts">
  import CatalogReply from './CatalogReply.svelte';
  import ReplyText from './ReplyText.svelte';
  import { useApp } from '../../../app/context.svelte';
  import { caseCode } from '../../../lib/format/caseCode';
  import { DEFAULT_ROLES } from '../../../domain';
  import { locale, roleLabel } from '../../../lib/i18n/index.svelte';
  import { Badge, Button, Card, Field, ListRow, NumberSafeText, Photo, Sheet, ShortcutTiles, Text, Timeline } from '../../../ui';
  import { label as orderLabel } from '../dispatch/strings';
  import { loadCaseContext, manualLink, type CaseContext } from './context';
  import { strings as s } from './strings';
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

  let context = $state<CaseContext | null>(null);
  let siteOpen = $state(false);
  const sharedId = $derived($review?.shared?.id);
  $effect(() => {
    const shared = $review?.shared;
    if (!sharedId || !shared) { context = null; return; }
    let current = true;
    void loadCaseContext(app.repo, app.session.membership.networkId, shared).then(c => { if (current) context = c; });
    return () => { current = false; };
  });
  const dateTime = (iso: string) => new Date(iso).toLocaleString(locale() === 'pl' ? 'pl-PL' : 'en-GB',
    { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const creatorRole = $derived.by(() => {
    const role = context?.order?.createdBy.role;
    const known = role && role.startsWith('net_') ? DEFAULT_ROLES.find(r => r.id === role) : undefined;
    return known ? roleLabel(known) : null;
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
  <Text as="p" variant="body"><span role="status">{s.openingCase}</span></Text>
{:else if !$review.shared}
  <Text as="h1" variant="title">{s.caseUnavailable}</Text>
  <Button variant="link" href="#/network/queue" icon="back">{s.queue}</Button>
{:else}
  {@const shared = $review.shared}
  {@const card = shared.payload.card}
  {@const site = shared.payload.site}
  {@const model = card.equipment || shared.payload.device.model || s.approvedCase}
  {@const serial = shared.payload.device.serialNumber || card.serialNumber}
  {@const result = outcome(shared)}
  {@const tech = $review.technician}
  {@const code = caseCode(shared)}
  {@const facts = [
    [s.symptom, card.symptom],
    [s.workDone, card.workDone],
    [s.site, site && [site.addressLine, [site.postalCode, site.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')],
    [s.contactSharedByTechnician, site && [site.contactName, site.contactPhone].filter(Boolean).join(' · ')],
    [s.access, site?.accessNotes],
    [s.warranty, $review.warrantyUntil && s.validUntil + ' ' + new Date($review.warrantyUntil).toLocaleDateString(locale() === 'pl' ? 'pl-PL' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' })],
  ].filter(([, value]) => value)}
  <header class="top">
    <div class="title">
      <Button variant="link" href="#/network/queue" icon="back">{s.queue}</Button>
      <Text as="h1" variant="title">{code} · {model}</Text>
      {#if serial}<Badge tone="neutral" mono>{serial}</Badge>{/if}
      {#if result}<Badge tone={result.tone}>{result.label}</Badge>{/if}
      {#if shared.decision}<Badge origin={shared.decision.origin} />{/if}
    </div>
    {#if canSend && shared.visitId}
      <Button variant="primary" disabled={$review.reply !== 'editing' || !$review.text.trim()} onclick={() => review?.approve()}>{s.sendReply}</Button>
    {/if}
  </header>

  <div class="shortcuts">
    <!-- A tile leads only where the role may go: Library needs library.read, visits need workorder.assign. -->
    <ShortcutTiles label={s.shortcuts} items={[
      ...(app.session.can('library.read') ? [{ label: s.manual, icon: 'book' as const, href: manualLink(context?.device ?? null) }] : []),
      { label: s.deviceHistory, icon: 'clock', href: '#/network/devices?from=case' },
      { label: s.customer, icon: 'customers', onclick: () => { siteOpen = true; }, count: context?.earlier.length },
      ...(app.session.can('workorder.assign') ? [{ label: s.openedByTile, icon: 'profile' as const, href: `#/network/dispatch?technician=${encodeURIComponent(shared.technicianId)}` }] : []),
    ]} />
    <Text as="p" variant="caption" tone="muted">
      {s.openedBy(tech ?? s.technician, dateTime(shared.createdAt))}{#if creatorRole}{' · '}{s.workOrderBy(creatorRole)}{/if}
    </Text>
  </div>

  <Sheet bind:open={siteOpen} title={s.customer}>
    <div class="stack">
      {#if context?.site}
        {@const place = context.site}
        <Text as="p" variant="body"><strong>{place.addressLine}</strong>, {place.postalCode} {place.city}</Text>
        {#if place.contactName || place.contactPhone}<Text as="p" variant="body">{[place.contactName, place.contactPhone].filter(Boolean).join(' · ')}</Text>{/if}
        {#if place.accessNotes}<Text as="p" variant="body">{place.accessNotes}</Text>{/if}
        <Text as="p" variant="caption" tone="muted">{context.siteSource === 'case' ? s.siteFromCase : s.siteFromOrder}</Text>
        <Text as="h3" variant="eyebrow">{s.earlier(context.earlier.length)}</Text>
        {#if context.earlier.length}
          <ul class="stack">
            {#each context.earlier as order (order.id)}
              <li><ListRow title={order.reportedSymptom} meta={`${dateTime(order.reportedAt)} · ${orderLabel('order', order.status)}`} /></li>
            {/each}
          </ul>
        {:else}
          <Text as="p" variant="body" tone="muted">{s.noEarlier}</Text>
        {/if}
      {:else}
        <Text as="p" variant="body">{s.noSite}</Text>
      {/if}
      <Card tone="inset"><Text as="p" variant="caption">{s.fileStays}</Text></Card>
    </div>
  </Sheet>

  <div class="split">
    <Card label={s.approvedExport}>
      <div class="stack">
        <div class="row">
          <Text as="h2" variant="eyebrow">{s.approvedExport} ({formatBytes(shared.privacyStats.bytesSent)})</Text>
          <Text variant="caption" tone="muted" mono>{shortHash(shared.payload.imageSha256)}</Text>
        </div>
        <div class="export">
          {#if photo}<Photo src={photo} alt={s.maskedCaseEvidence} width={260} />{/if}
          <div class="facts">
            {#if !photo}<Text as="p" variant="body" tone="muted">{s.noPhotoShared}</Text>{/if}
            <Text as="p" variant="body"><strong>{model}</strong>{#if serial}{' · '}<Text mono variant="body"><NumberSafeText text={serial} /></Text>{/if}
              <Button variant="link" href="#/network/devices?from=case">{s.deviceHistory} →</Button></Text>
            {#each facts as [label, value] (label)}
              <Text as="p" variant="body"><Text variant="body" tone="muted">{label}</Text> {value}</Text>
            {/each}
          </div>
        </div>
        <Card tone="inset">
          <Text as="p" variant="caption"><strong>{s.received} ({formatBytes(shared.privacyStats.bytesSent)}):</strong> {received(shared)}</Text>
          <Text as="p" variant="caption"><strong>{s.staysOnPhone} ({formatBytes(shared.privacyStats.bytesKeptOnDevice)}):</strong> {keptOnPhone(shared)}</Text>
        </Card>
        <Card tone="inset">
          <div class="stack">
            <Text as="h2" variant="eyebrow">{s.caseActivity} ({code})</Text>
            <Timeline events={timeline(shared, tech, $review.procedure)} />
          </div>
        </Card>
      </div>
    </Card>

    <Card label={s.thread}>
      <div class="stack">
        <div class="row">
          <Text as="h2" variant="eyebrow">{s.thread} · {tech ?? s.technicianTitle} ({code})</Text>
          {#if $review.reply === 'editing' || $review.reply === 'sending'}<Badge origin={$review.origin} />{/if}
        </div>
        {#if !$review.threadReady}<Text as="p" variant="body"><span role="status">{s.loadingConversation}</span></Text>
        {:else}
          <ol class="stack" aria-label={s.conversation}>
            {#each $review.messages as message (message.id)}
              <li><Card tone="inset"><ReplyText sender="{message.from.id === shared.technicianId ? (tech ?? s.technicianTitle) : s.network} · {clock(message.at)}" text={message.text} plain={!message.from.role.startsWith('net_')} />{#if message.draftOrigin}<Badge origin={message.draftOrigin} />{/if}</Card></li>
            {/each}
          </ol>
        {/if}
        {#each shared.decision?.partsAvailability ?? [] as part (part.partNumber)}
          <Card tone="inset">
            <div class="row">
              <Text variant="caption"><strong>{s.part}</strong> {part.name} (<Text variant="caption" mono><NumberSafeText text={part.partNumber} /></Text>)</Text>
              <Badge tone={part.inVan > 0 ? 'success' : 'attention'}>{s.van} {part.inVan} · {s.wh} {part.inWarehouse}</Badge>
            </div>
          </Card>
        {/each}
        {#if canSend && !shared.visitId}
          {#key shared.id}<CatalogReply {shared} />{/key}
        {:else if canSend}
          <div class="composer">
            <div class="grow"><Field multiline label="{s.replyTo} {tech ?? s.technician} ({code})" value={$review.text}
              disabled={sending || $review.reply === 'generating'} oninput={type}
              error={$review.reply === 'editing' ? $review.notice || undefined : undefined} /></div>
            {#if $review.reply === 'closed'}<Button variant="secondary" onclick={() => review?.start(true)}>{s.suggestReply}</Button>{/if}
          </div>
          <div class="row">
            {#if $review.reply !== 'closed'}
              <Button variant="link" disabled={sending} onclick={() => review?.cancel()}>{s.cancel}</Button>
            {/if}
            {#if $review.reply === 'generating'}<Text variant="caption"><span role="status">{s.preparingDraft}</span></Text>{/if}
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
  .shortcuts { display: grid; gap: var(--rb-s-2); margin-bottom: var(--rb-s-5); }
  .split { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 0.75fr); gap: var(--rb-s-5); align-items: start; }
  .stack { display: grid; gap: var(--rb-s-3); margin: 0; padding: 0; list-style: none; }
  .row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--rb-s-2); }
  .export { display: flex; flex-wrap: wrap; gap: var(--rb-s-4); align-items: flex-start; }
  .facts { flex: 1 1 280px; min-width: 0; display: grid; gap: var(--rb-s-2); }
  .composer { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--rb-s-3); }
  .grow { flex: 1 1 240px; min-width: 0; }
  @media (max-width: 1100px) { .split { grid-template-columns: minmax(0, 1fr); } }
</style>
