<script lang="ts">
  import { useApp } from '../../../app/context.svelte';
  import type { DocLibraryEntry, FieldAction } from '../../../domain';
  import { Badge, Banner, Button, Card, ListRow, NumberSafeText, Text } from '../../../ui';
  import { actionCode, approvalBlock, fileName, openLibrary, packModels, qualifications } from './library';

  const app = useApp();
  let library = $state<ReturnType<typeof openLibrary>>();
  let selectedId = $state('');
  let busy = $state(false);
  let failure = $state('');

  $effect(() => {
    const current = openLibrary(app);
    library = current;
    return () => current.dispose();
  });

  const view = $derived($library);
  const canVerify = $derived(app.session.can('library.verify'));
  const canApprove = $derived(app.session.can('fieldaction.approve'));
  const firstPick = $derived(view?.actions.find(a => a.status === 'ai_draft')?.id ?? view?.docs.find(d => d.status === 'proposed')?.id ?? '');
  const pickedId = $derived(selectedId || firstPick);
  const doc = $derived(view?.docs.find(d => d.id === pickedId));
  const action = $derived(view?.actions.find(a => a.id === pickedId));
  const blocked = $derived(view && action?.status === 'ai_draft' ? approvalBlock(action, view.docs, view.packs, app.session.membership.networkId) : null);

  const docTone = (d: DocLibraryEntry) => (d.status === 'verified' ? 'success' : 'attention');
  const actionTone = (a: FieldAction) => (a.status === 'approved' ? 'success' : a.status === 'withdrawn' ? 'neutral' : 'attention');
  const actionLabel = (a: FieldAction) => (a.status === 'approved' ? 'Approved' : a.status === 'withdrawn' ? 'Withdrawn' : 'Draft');

  async function run(task: () => Promise<void>) {
    busy = true;
    failure = '';
    try {
      await task();
    } catch (e) {
      failure = (e as Error).message;
    } finally {
      busy = false;
    }
  }
</script>

{#if !view?.ready}
  <Text as="p" variant="body"><span role="status">Opening library…</span></Text>
{:else}
  <header class="top">
    <div class="title">
      <Text as="h1" variant="title">Library</Text>
      {#if action}<Badge origin={action.draftedBy.origin} />{/if}
    </div>
    <div class="actions">
      {#if action && canApprove && action.status !== 'withdrawn'}
        <Button variant="link" disabled={busy} onclick={() => run(() => library!.withdraw(action))}>Withdraw {actionCode(action)}</Button>
      {/if}
      {#if action?.status === 'ai_draft' && canApprove && !blocked}
        <Button variant="primary" disabled={busy} onclick={() => run(() => library!.approve(action, view))}>Approve {actionCode(action)}</Button>
      {:else if doc?.status === 'proposed' && canVerify}
        <Button variant="primary" disabled={busy} onclick={() => run(() => library!.verify(doc))}>Verify {doc.title}</Button>
      {/if}
    </div>
  </header>

  {#if blocked}<div class="notice"><Banner kind="stop" title="Cannot approve {action ? actionCode(action) : ''}">{blocked}</Banner></div>{/if}
  {#if failure}<div class="notice"><Banner kind="stop" title="Not saved">{failure}</Banner></div>{/if}

  <div class="split">
    <Card label="Manuals & warranty PDFs">
      <div class="stack">
        <Text as="h2" variant="eyebrow">Manuals &amp; warranty PDFs</Text>
        <ul class="stack">
          {#each view.docs as d (d.id)}
            <li><Card tone="inset" padding="none" accent={d.id === pickedId ? 'info' : 'none'}>
              <ListRow title={d.title} onclick={() => (selectedId = d.id)}>
                {#snippet below()}
                  {#if d.status === 'verified'}
                    <Text variant="caption" tone="muted" mono><NumberSafeText text="{fileName(d.url)}{d.pages ? ` · ${d.pages}\u00a0p.` : ''}" /></Text>
                  {:else}
                    <Text variant="caption" tone="muted">Proposed by {view.proposers.get(d.proposedBy.id) ?? 'technician'}</Text>
                  {/if}
                {/snippet}
                {#snippet trailing()}<Badge tone={docTone(d)}>{d.status === 'verified' ? 'Verified' : 'Review'}</Badge>{/snippet}
              </ListRow>
            </Card></li>
          {/each}
        </ul>
      </div>
    </Card>

    <Card label="Field actions">
      <div class="stack">
        <Text as="h2" variant="eyebrow">Field actions</Text>
        <ul class="stack">
          {#each view.actions as a (a.id)}
            {@const models = packModels(a, view.packs)}
            {@const quals = qualifications(a)}
            <li><Card tone="inset" padding="none" accent={a.id === pickedId ? 'info' : 'none'}>
              <ListRow title="{actionCode(a)} · {a.title}" onclick={() => (selectedId = a.id)}>
                {#snippet below()}
                  {#if a.status === 'ai_draft'}
                    <Text variant="caption"><NumberSafeText text="{models} p.&nbsp;{a.source.pdfPage}: “{a.source.quote}”{quals ? ` Requires ${quals}.` : ''}" /></Text>
                  {:else}
                    <Text variant="caption" tone="muted"><NumberSafeText text="{models} p.&nbsp;{a.source.pdfPage}{quals ? ` · ${quals}` : ''} · {a.voidsWarranty ? 'Voids warranty' : 'Keeps warranty'}" /></Text>
                  {/if}
                {/snippet}
                {#snippet trailing()}<Badge tone={actionTone(a)}>{actionLabel(a)}</Badge>{/snippet}
              </ListRow>
            </Card></li>
          {/each}
        </ul>
      </div>
    </Card>
  </div>
{/if}

<style>
  .top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--rb-s-3); margin-bottom: var(--rb-s-5); }
  .title, .actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--rb-s-3); min-width: 0; }
  .notice { margin-bottom: var(--rb-s-4); }
  .split { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 0.75fr); gap: var(--rb-s-5); align-items: start; }
  .stack { display: grid; gap: var(--rb-s-3); margin: 0; padding: 0; list-style: none; }
  @media (max-width: 1100px) { .split { grid-template-columns: minmax(0, 1fr); } }
</style>
