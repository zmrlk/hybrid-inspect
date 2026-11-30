<script lang="ts">
  import { strings as s } from './strings';
  import type { Message, SharedCase } from '../../../domain';
  import { caseCode } from '../../../lib/format/caseCode';
  import { ActiveCaseBar, Badge, Button, Card, EmptyState, Field, ListRow, Text } from '../../../ui';
  import { previewLine } from './inbox';
  import { useMessages } from './useMessages.svelte';
  import ReplyText from '../../network/case/ReplyText.svelte';
  import { t } from '../../../lib/i18n/index.svelte';
  import { isJury } from '../../start/jury';

  const inbox = useMessages();
  const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });

  const model = (item: SharedCase) => item.payload.device.model || item.payload.card.equipment || item.deviceId;
  const title = (item: SharedCase) => caseCode(item) + ' · ' + model(item);

  type Tone = 'success' | 'attention' | 'danger' | 'neutral';
  const verdicts: Record<NonNullable<SharedCase['decision']>['kind'], { tone: Tone; text: string }> = $derived({
    fix_on_site: { tone: 'success', text: s.fixOnSite },
    file_warranty_claim: { tone: 'neutral', text: s.claim },
    escalate: { tone: 'attention', text: s.escalated },
    collect_evidence: { tone: 'attention', text: s.missingEvidence },
    stop: { tone: 'danger', text: s.stop },
  });

  function verdict(item: SharedCase) {
    if (!item.decision) return null;
    const { tone, text } = verdicts[item.decision.kind];
    if (item.decision.kind === 'collect_evidence') return { tone, text };
    const source = item.decision.kind === 'stop' ? item.decision.stopRuleIds[0] : item.decision.fieldActionId;
    return { tone, text: (source && inbox.codes.get(source)) || text };
  }

  const sender = (message: Message) => message.from.role.startsWith('net_') ? s.networkSender : s.selfSender;
</script>

<div class="screen">
  {#if inbox.selected}
    <ActiveCaseBar caseId={caseCode(inbox.selected)} model={model(inbox.selected)} href={inbox.selected.visitId ? '#/tech/case' : '#/tech/job'} />
  {/if}

  {#if isJury()}<div><Button variant="link" size="touch" href="#/">{t('app.start')}</Button></div>{/if}
  <Text as="h1" variant="display">{s.title}</Text>

  {#if inbox.cases && !inbox.cases.length}
    <EmptyState title={s.emptyCases} />
  {:else if inbox.cases}
    <Card padding="none" label={s.caseList}>
      {#each inbox.cases as item (item.id)}
        {@const badge = verdict(item)}
        {@const summary = item.decision?.summary || item.payload.card.nextStep}
        {@const thumbnail = inbox.thumbnails.get(item.id)}
        <ListRow title={title(item)} meta={summary ? previewLine(summary) : undefined} image={thumbnail ? { src: thumbnail, alt: '' } : undefined} onclick={() => inbox.open(item.id)}>
          {#snippet trailing()}
            {#if badge}<Badge tone={badge.tone}>{badge.text}</Badge>{/if}
          {/snippet}
        </ListRow>
      {/each}
    </Card>

    {#if inbox.selected}
      <Card label={s.threadFor(caseCode(inbox.selected))}>
        <div class="thread">
          <div class="head">
            <Text variant="caption" tone="muted">{title(inbox.selected)}</Text>
            {#if inbox.canCapture && inbox.selected.visitId}
              <Button variant="link" href="#/tech/capture" icon="camera">{s.photo}</Button>
            {/if}
          </div>
          {#if inbox.messages && !inbox.messages.length}
            <p>{s.emptyThread}</p>
          {:else if inbox.messages}
            <ol aria-label={s.threadLabel}>
              {#each inbox.messages as message (message.id)}
                <li>
                  <Card tone="inset" accent={message.kind === 'info_request' ? 'info' : 'none'}><ReplyText sender="{sender(message)} · {clock.format(new Date(message.at))}" text={message.text} plain={!message.from.role.startsWith('net_')} />{#if message.draftOrigin}<Badge origin={message.draftOrigin} />{/if}</Card>
                </li>
              {/each}
            </ol>
          {/if}
          {#if inbox.reply}
            <Field label={s.replyLabel} multiline value={inbox.reply.text} disabled={inbox.reply.phase === 'sending'} error={inbox.reply.error}
              oninput={(event) => inbox.edit((event.currentTarget as HTMLTextAreaElement).value)} />
            <Button variant="primary" size="touch" block disabled={!inbox.reply.text.trim() || inbox.reply.phase === 'sending'} onclick={inbox.send}>
              {inbox.reply.phase === 'sending' ? s.sending : s.sendReply}
            </Button>
            <p role="status">{inbox.reply.phase === 'sent' ? s.sent : ''}</p>
          {/if}
        </div>
      </Card>
    {:else}
      <p>{s.selectCase}</p>
    {/if}
  {/if}
</div>

<style>
  .screen, .thread { display: grid; gap: var(--rb-s-4); }
  .screen { max-width: 640px; margin-inline: auto; }
  .thread { gap: var(--rb-s-3); }
  .head { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-3); }
  ol { display: grid; gap: var(--rb-s-2); margin: 0; padding: 0; list-style: none; }
  li { overflow-wrap: anywhere; }
</style>
