<script lang="ts">
  import { useApp } from '../../../app/context.svelte';
  import { Badge } from '../../../ui';
  import { openNetworkCase } from './networkCase';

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
</script>

{#if !$review || $review.status === 'loading'}
  <p role="status">Opening case…</p>
{:else if !$review.shared}
  <h1>Case unavailable</h1>
  <a href="#/network/queue">Back to cases</a>
{:else}
  {@const shared = $review.shared}
  {@const card = shared.payload.card}
  {@const site = shared.payload.site}
  <h1>{card.equipment || shared.payload.device.model || 'Approved case'}</h1>
  <p>Case {shared.id} · {shared.payload.device.serialNumber || card.serialNumber || 'Serial unavailable'}</p>
  <h2>Service card</h2>
  <dl>
    {#each [['Symptom', card.symptom], ['Work done', card.workDone], ['Next step', card.nextStep], ['Severity', card.severity]] as [label, value]}
      {#if value}<dt>{label}</dt><dd>{value}</dd>{/if}
    {/each}
  </dl>
  {#if photo}<img src={photo} alt="Approved masked case evidence" width="240" />{:else}<p>No shared photo available.</p>{/if}
  {#if shared.decision}
    <h2>Service decision</h2>
    <p>{shared.decision.summary}</p>
    <Badge origin={shared.decision.origin} />
    {#each shared.decision.docAnswer.citations as citation}
      <blockquote>{citation.quote}{#if citation.pdfPage} (page {citation.pdfPage}){/if}</blockquote>
    {/each}
  {/if}
  {#if site}
    <h2>Approved site</h2>
    <p>{[site.addressLine, site.postalCode, site.city, site.contactName, site.contactPhone, site.accessNotes].filter(Boolean).join(' · ')}</p>
  {/if}
  <h2>Conversation</h2>
  {#if !$review.threadReady}<p>Loading conversation…</p>
  {:else if !$review.messages.length}<p>No messages yet.</p>
  {:else}
    <ol>{#each $review.messages as message (message.id)}<li>{message.from.role.startsWith('net_') ? 'Network' : 'Technician'} · {message.text}</li>{/each}</ol>
  {/if}
  {#if app.session.can('message.send') && $review.threadReady}
    {#if $review.reply === 'closed'}
      <button onclick={() => review?.start()}>Write reply</button>
      <button onclick={() => review?.start(true)}>Suggest reply</button>
    {:else if $review.reply === 'generating'}
      <p role="status">Preparing draft…</p>
      <button onclick={() => review?.cancel()}>Cancel</button>
    {:else}
      <Badge origin={$review.origin} />
      <label>Reply to technician
        <textarea value={$review.text} disabled={$review.reply === 'sending'} oninput={e => review?.edit(e.currentTarget.value)}></textarea>
      </label>
      <button disabled={$review.reply === 'sending'} onclick={() => review?.approve()}>Approve and send</button>
      <button disabled={$review.reply === 'sending'} onclick={() => review?.cancel()}>Cancel</button>
    {/if}
    {#if $review.notice}<p role="status">{$review.notice}</p>{/if}
  {/if}
{/if}
