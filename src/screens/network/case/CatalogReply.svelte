<script lang="ts">
  import type { SharedCase } from '../../../domain';
  import { useApp } from '../../../app/context.svelte';
  import { Button, OptionList, Text } from '../../../ui';
  import { caseContactNames, manualDraft, openReply, sendReply } from '../../../ai/reply-draft/reply';
  import { catalogReplies } from './catalogReplies';
  import ReplyText from './ReplyText.svelte';
  import { strings as s } from './strings';

  let { shared }: { shared: SharedCase } = $props();
  const app = useApp();
  const choices = $derived(catalogReplies(app.repo, shared));
  let selected = $state('');
  let busy = $state(false);
  let notice = $state('');
  let attempt = $state<{ id: string; at: string } | null>(null);

  async function send(text: string) {
    if (busy || !selected) return;
    busy = true;
    notice = '';
    const { repo, activeCaseId, session } = app;
    const from = { role: session.role.id, id: session.uid };
    try {
      const fresh = await repo.get('cases', activeCaseId);
      if (!fresh || fresh.id !== shared.id || fresh.visitId || fresh.payload.version !== shared.payload.version) throw new Error();
      const current = (await catalogReplies(repo, fresh)).find(choice => choice.id === selected);
      if (!current || current.text !== text || app.repo !== repo || app.activeCaseId !== fresh.id ||
          app.session.role.id !== from.role || app.session.uid !== from.id || !app.session.can('message.send')) throw new Error();
      const receipt = attempt ??= { id: crypto.randomUUID(), at: new Date().toISOString() };
      await sendReply(openReply(manualDraft(fresh.id)), text, {
        contactNames: await caseContactNames(repo, fresh), caseId: fresh.id, from, newId: () => receipt.id, now: () => receipt.at, save: message => repo.put('messages', message),
      });
      selected = '';
      attempt = null;
      notice = s.replySent;
    } catch { notice = s.sendFailed; }
    finally { busy = false; }
  }
</script>

{#await choices then options}
  <fieldset disabled={busy} class="reply-options">
    <OptionList label={s.sendReply} bind:value={selected} options={options.map(option => ({ value: option.id, title: option.title }))}
      onchange={() => { attempt = null; notice = ''; }} />
  </fieldset>
  {@const chosen = options.find(option => option.id === selected)}
  {#if chosen}
    <ReplyText text={chosen.text} />
    <Button variant="primary" disabled={busy} onclick={() => send(chosen.text)}>{s.sendReply}</Button>
  {/if}
{:catch}
  <Text variant="caption">{s.sendFailed}</Text>
{/await}
{#if notice}<span role="status">{notice}</span>{/if}

<style>
  .reply-options { min-width: 0; border: 0; margin: 0; padding: 0; }
</style>
