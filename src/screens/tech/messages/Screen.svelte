<script lang="ts">
  import { useApp } from '../../../app/context.svelte';
  import { Button, Field, ListRow } from '../../../ui';
  import { caseComposer, caseMessages, technicianCases } from './inbox';

  const app = useApp();
  const technicianId = $derived(app.session.role.side === 'technician' && app.session.can('case.read_own') ? app.technicianId : null);
  const cases = $derived(technicianCases(app.repo, technicianId));
  const selected = $derived($cases?.find((c) => c.id === app.activeCaseId));
  const messages = $derived(caseMessages(app.repo, selected?.id));
  const composer = $derived(selected && technicianId && app.session.can('message.send')
    ? caseComposer(app.repo, app.session.uid, selected.id, { role: app.session.role.id, id: technicianId })
    : null);
</script>

<h1>Messages</h1>
{#if $cases === null}
  <p>Loading cases…</p>
{:else if !$cases.length}
  <p>No shared cases for this technician.</p>
{:else}
  <nav aria-label="Case conversations">
    {#each $cases as item (item.id)}
      <ListRow title={item.payload.card.equipment || item.deviceId} meta={item.id} onclick={() => app.openCase(item.id)} />
    {/each}
  </nav>
  {#if selected}
    <h2>{selected.payload.card.equipment || selected.deviceId}</h2>
    {#if $messages === null}
      <p>Loading conversation…</p>
    {:else if !$messages.length}
      <p>No messages in this case.</p>
    {:else}
      <ol aria-label="Conversation">
        {#each $messages as message (message.id)}
          <li>
            <strong>{message.from.role.startsWith('net_') ? 'Network' : 'Technician'}</strong>
            {#if message.kind === 'info_request'} · Evidence request{:else if message.kind === 'status'} · Status update{/if}
            <p>{message.text}</p>
          </li>
        {/each}
      </ol>
    {/if}
    {#if composer && $composer}
      <Field label="Reply" multiline value={$composer.text} disabled={$composer.phase === 'sending'} error={$composer.error}
        oninput={(event) => composer?.edit((event.currentTarget as HTMLTextAreaElement).value)} />
      <Button variant="primary" size="touch" disabled={!$composer.text.trim() || $composer.phase === 'sending'} onclick={() => composer?.send()}>Send reply</Button>
      <p role="status">
        {#if $composer.phase === 'sending'}Sending…{:else if $composer.phase === 'sent'}Reply sent.{:else if $composer.text}Draft{/if}
      </p>
    {/if}
  {:else}
    <p>Select a case to read its conversation.</p>
  {/if}
{/if}
