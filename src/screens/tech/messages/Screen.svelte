<script lang="ts">
  import type { Message, SharedCase } from '../../../domain';
  import { Badge, Button, Card, EmptyState, Field, Icon, ListRow } from '../../../ui';
  import { useMessages } from './useMessages.svelte';

  const inbox = useMessages();
  const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });

  const title = (item: SharedCase) =>
    item.id + ' · ' + (item.payload.device.model || item.payload.card.equipment || item.deviceId);

  function tag(item: SharedCase): { tone: 'success' | 'danger'; text: string } | null {
    if (item.decision?.fieldActionId) return { tone: 'success', text: item.decision.fieldActionId };
    if (item.decision?.kind === 'stop') return { tone: 'danger', text: 'Stop' };
    return null;
  }

  const sender = (message: Message) => message.from.role.startsWith('net_') ? 'Network' : 'You';
</script>

<div class="screen">
  {#if inbox.selected}
    <Card tone="dark" label="Active case">
      <div class="active">
        <span>Active · {title(inbox.selected)}</span>
        <a href="#/tech/case">Resume →</a>
      </div>
    </Card>
  {/if}

  <h1>Messages</h1>

  {#if inbox.cases && !inbox.cases.length}
    <EmptyState title="No shared cases for this technician." />
  {:else if inbox.cases}
    <Card padding="none" label="Case conversations">
      {#each inbox.cases as item (item.id)}
        {@const badge = tag(item)}
        <ListRow title={title(item)} meta={item.decision?.summary || item.payload.card.nextStep || undefined} onclick={() => inbox.open(item.id)}>
          {#snippet trailing()}
            {#if badge}<Badge tone={badge.tone}>{badge.text}</Badge>{/if}
          {/snippet}
        </ListRow>
      {/each}
    </Card>

    {#if inbox.selected}
      <Card label="Conversation for {inbox.selected.id}">
        <div class="thread">
          <div class="head">
            <span class="eyebrow">{title(inbox.selected)}</span>
            {#if inbox.canCapture}
              <a class="photo" href="#/tech/capture"><Icon name="camera" size={16} />Photo</a>
            {/if}
          </div>
          {#if inbox.messages && !inbox.messages.length}
            <p class="muted">No messages in this case.</p>
          {:else if inbox.messages}
            <ol aria-label="Conversation">
              {#each inbox.messages as message (message.id)}
                <li class:request={message.kind === 'info_request'}>{sender(message)} ({clock.format(new Date(message.at))}): {message.text}</li>
              {/each}
            </ol>
          {/if}
          {#if inbox.reply}
            <Field label="Reply" multiline value={inbox.reply.text} disabled={inbox.reply.phase === 'sending'} error={inbox.reply.error}
              oninput={(event) => inbox.edit((event.currentTarget as HTMLTextAreaElement).value)} />
            <Button variant="primary" size="touch" block disabled={!inbox.reply.text.trim() || inbox.reply.phase === 'sending'} onclick={inbox.send}>
              {inbox.reply.phase === 'sending' ? 'Sending…' : 'Send reply'}
            </Button>
            <p class="muted" role="status">{inbox.reply.phase === 'sent' ? 'Reply sent.' : ''}</p>
          {/if}
        </div>
      </Card>
    {:else}
      <p class="muted">Select a case to read its conversation.</p>
    {/if}
  {/if}
</div>

<style>
  .screen, .thread { display: grid; gap: var(--rb-s-4); }
  .thread { gap: var(--rb-s-3); }
  h1 { margin: 0; font: var(--rb-t-display); }
  .active, .head { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-3); }
  .active { font: var(--rb-t-body-strong); }
  .active a { display: inline-flex; align-items: center; min-height: var(--rb-hit); color: var(--rb-on-dark); }
  .active a:active { color: var(--rb-on-dark-muted); }
  .eyebrow { font: var(--rb-t-caption); color: var(--rb-ink-muted); }
  .photo { display: inline-flex; align-items: center; gap: var(--rb-s-1); min-height: var(--rb-hit); font: var(--rb-t-body-strong); color: var(--rb-ink); }
  .photo:active { color: var(--rb-ink-muted); }
  a:focus-visible { outline: 2px solid var(--rb-focus); outline-offset: 2px; }
  ol { display: grid; gap: var(--rb-s-2); margin: 0; padding: 0; list-style: none; }
  li { padding: var(--rb-s-3); border-radius: var(--rb-r-md); background: var(--rb-bg); overflow-wrap: anywhere; }
  li.request { box-shadow: inset 4px 0 0 var(--rb-ai); }
  .muted { margin: 0; font: var(--rb-t-caption); color: var(--rb-ink-muted); }
  @media (prefers-reduced-motion: reduce) { a { transition: none; } }
</style>
