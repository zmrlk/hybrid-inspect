<script lang="ts">
  import type { Message, SharedCase } from '../../../domain';
  import { caseCode } from '../../../lib/format/caseCode';
  import { ActiveCaseBar, Badge, Button, Card, EmptyState, Field, Icon, ListRow } from '../../../ui';
  import { previewLine } from './inbox';
  import { useMessages } from './useMessages.svelte';

  const inbox = useMessages();
  const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });

  const model = (item: SharedCase) => item.payload.device.model || item.payload.card.equipment || item.deviceId;
  const title = (item: SharedCase) => caseCode(item) + ' · ' + model(item);

  type Tone = 'success' | 'attention' | 'danger' | 'neutral';
  const verdicts: Record<NonNullable<SharedCase['decision']>['kind'], { tone: Tone; text: string }> = {
    fix_on_site: { tone: 'success', text: 'Fix on site' },
    file_warranty_claim: { tone: 'neutral', text: 'Warranty claim' },
    escalate: { tone: 'attention', text: 'Escalated' },
    collect_evidence: { tone: 'attention', text: 'Missing evidence' },
    stop: { tone: 'danger', text: 'Stop' },
  };

  function verdict(item: SharedCase) {
    if (!item.decision) return null;
    const { tone, text } = verdicts[item.decision.kind];
    if (item.decision.kind === 'collect_evidence') return { tone, text };
    const source = item.decision.kind === 'stop' ? item.decision.stopRuleIds[0] : item.decision.fieldActionId;
    return { tone, text: (source && inbox.codes.get(source)) || text };
  }

  const sender = (message: Message) => message.from.role.startsWith('net_') ? 'Network' : 'You';
</script>

<div class="screen">
  {#if inbox.selected}
    <ActiveCaseBar caseId={caseCode(inbox.selected)} model={model(inbox.selected)} href="#/tech/case" />
  {/if}

  <h1>Messages</h1>

  {#if inbox.cases && !inbox.cases.length}
    <EmptyState title="No shared cases for this technician." />
  {:else if inbox.cases}
    <Card padding="none" label="Case conversations">
      {#each inbox.cases as item (item.id)}
        {@const badge = verdict(item)}
        {@const summary = item.decision?.summary || item.payload.card.nextStep}
        {@const thumbnail = inbox.thumbnails.get(item.id)}
        <ListRow title={title(item)} meta={summary ? previewLine(summary) : undefined} onclick={() => inbox.open(item.id)}>
          {#snippet leading()}
            {#if thumbnail}<img class="thumb" src={thumbnail} alt="" />{/if}
          {/snippet}
          {#snippet trailing()}
            {#if badge}<Badge tone={badge.tone}>{badge.text}</Badge>{/if}
          {/snippet}
        </ListRow>
      {/each}
    </Card>

    {#if inbox.selected}
      <Card label="Conversation for {caseCode(inbox.selected)}">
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
                <li>
                  <Card tone="inset" accent={message.kind === 'info_request' ? 'info' : 'none'}>{sender(message)} ({clock.format(new Date(message.at))}): {message.text}</Card>
                </li>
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
  .head { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-3); }
  .eyebrow { font: var(--rb-t-caption); color: var(--rb-ink-muted); }
  .photo { display: inline-flex; align-items: center; gap: var(--rb-s-1); min-height: var(--rb-hit); font: var(--rb-t-body-strong); color: var(--rb-ink); }
  .photo:active { color: var(--rb-ink-muted); }
  a:focus-visible { outline: 2px solid var(--rb-focus); outline-offset: 2px; }
  ol { display: grid; gap: var(--rb-s-2); margin: 0; padding: 0; list-style: none; }
  li { overflow-wrap: anywhere; }
  .thumb { display: block; width: var(--rb-s-7); height: var(--rb-visit-thumb-h); object-fit: cover; border-radius: var(--rb-r-sm); }
  .muted { margin: 0; font: var(--rb-t-caption); color: var(--rb-ink-muted); }
  @media (prefers-reduced-motion: reduce) { a { transition: none; } }
</style>
