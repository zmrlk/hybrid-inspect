<script lang="ts">
  import { Button, Field, ListRow } from '../../../ui';
  import { useMessages } from './useMessages.svelte';

  const inbox = useMessages();
</script>

<h1>Messages</h1>
{#if inbox.cases === null}
  <p>Loading cases…</p>
{:else if !inbox.cases.length}
  <p>No shared cases for this technician.</p>
{:else}
  <nav aria-label="Case conversations">
    {#each inbox.cases as item (item.id)}
      <ListRow title={item.payload.card.equipment || item.deviceId} meta={item.id} onclick={() => inbox.open(item.id)} />
    {/each}
  </nav>
  {#if inbox.selected}
    <h2>{inbox.selected.payload.card.equipment || inbox.selected.deviceId}</h2>
    {#if inbox.messages === null}
      <p>Loading conversation…</p>
    {:else if !inbox.messages.length}
      <p>No messages in this case.</p>
    {:else}
      <ol aria-label="Conversation">
        {#each inbox.messages as message (message.id)}
          <li>
            <strong>{message.from.role.startsWith('net_') ? 'Network' : 'Technician'}</strong>
            {#if message.kind === 'info_request'} · Evidence request{:else if message.kind === 'status'} · Status update{/if}
            <p>{message.text}</p>
          </li>
        {/each}
      </ol>
    {/if}
    {#if inbox.reply}
      <Field label="Reply" multiline value={inbox.reply.text} disabled={inbox.reply.phase === 'sending'} error={inbox.reply.error}
        oninput={(event) => inbox.edit((event.currentTarget as HTMLTextAreaElement).value)} />
      <Button variant="primary" size="touch" disabled={!inbox.reply.text.trim() || inbox.reply.phase === 'sending'} onclick={inbox.send}>Send reply</Button>
      <p role="status">
        {#if inbox.reply.phase === 'sending'}Sending…{:else if inbox.reply.phase === 'sent'}Reply sent.{:else if inbox.reply.text}Draft{/if}
      </p>
    {/if}
  {:else}
    <p>Select a case to read its conversation.</p>
  {/if}
{/if}
