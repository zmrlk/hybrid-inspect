<script lang="ts">
  import { useApp } from '../../../app/context.svelte';
  import type { DocLibraryEntry, FieldAction } from '../../../domain';
  import { Badge, Banner, Button, Card, ListRow, NumberSafeText, Text } from '../../../ui';
  import { actionCode, approvalBlock, fileName, filterLibrary, openLibrary, packModels, qualifications } from './library';
  import { strings as s } from './strings';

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
  const query = () => new URLSearchParams(location.hash.split('?')[1] ?? '');
  let params = $state(query());
  $effect(() => {
    const sync = () => { params = query(); selectedId = ''; };
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  });
  const packId = $derived(params.get('pack'));
  const model = $derived(params.get('model'));
  const shown = $derived(view ? filterLibrary(view, packId, model) : { pack: null, docs: [], actions: [] });
  const canVerify = $derived(app.session.can('library.verify'));
  const canApprove = $derived(app.session.can('fieldaction.approve'));
  const firstPick = $derived(shown.actions.find(a => a.status === 'ai_draft')?.id ?? shown.docs.find(d => d.status === 'proposed')?.id ?? '');
  const pickedId = $derived(selectedId || firstPick);
  const doc = $derived(shown.docs.find(d => d.id === pickedId));
  const action = $derived(shown.actions.find(a => a.id === pickedId));
  let blocked = $state<string | null>(null);
  let checking = $state(false);
  $effect(() => {
    let active = true;
    blocked = null;
    checking = !!view && action?.status === 'ai_draft';
    if (view && action?.status === 'ai_draft') {
      void approvalBlock(action, view.docs, view.packs, app.session.membership.networkId).then(reason => {
        if (active) { blocked = reason; checking = false; }
      });
    }
    return () => { active = false; };
  });

  const docTone = (d: DocLibraryEntry) => (d.status === 'verified' ? 'success' : 'attention');
  const actionTone = (a: FieldAction) => (a.status === 'approved' ? 'success' : a.status === 'withdrawn' ? 'neutral' : 'attention');
  const actionLabel = (a: FieldAction) => (a.status === 'approved' ? s.approved : a.status === 'withdrawn' ? s.withdrawn : s.draft);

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
  <Text as="p" variant="body"><span role="status">{s.openingLibrary}</span></Text>
{:else}
  <header class="top">
    <div class="title">
      <Text as="h1" variant="title">{s.library}</Text>
      {#if action}<Badge origin={action.draftedBy.origin} />{/if}
    </div>
    <div class="actions">
      {#if action && canApprove && action.status !== 'withdrawn'}
        <Button variant="link" disabled={busy} onclick={() => run(() => library!.withdraw(action))}>{s.withdraw} {actionCode(action)}</Button>
      {/if}
      {#if action?.status === 'ai_draft' && canApprove && !checking && !blocked}
        <Button variant="primary" disabled={busy} onclick={() => run(() => library!.approve(action, view))}>{s.approve} {actionCode(action)}</Button>
      {:else if doc?.status === 'proposed' && canVerify}
        <Button variant="primary" disabled={busy} onclick={() => run(() => library!.verify(doc))}>{s.verify} {doc.title}</Button>
      {/if}
    </div>
  </header>

  {#if packId}
    <div class="notice">
      <Banner kind="info" title={shown.pack && (shown.docs.length || shown.actions.length)
        ? s.filtered(model ? `${shown.pack.manufacturer} ${model}` : `${shown.pack.manufacturer} ${shown.pack.models.join(', ')}`) : s.noMatch}>
        {#snippet action()}<Button variant="link" href="#/network/library">{s.showAll}</Button>{/snippet}
      </Banner>
    </div>
  {/if}
  {#if blocked}<div class="notice"><Banner kind="stop" title="{s.cannotApprove} {action ? actionCode(action) : ''}">{blocked}</Banner></div>{/if}
  {#if failure}<div class="notice"><Banner kind="stop" title={s.notSaved}>{failure}</Banner></div>{/if}

  <div class="split">
    <Card label={s.manualsWarrantyPdfs}>
      <div class="stack">
        <Text as="h2" variant="eyebrow">{s.manualsWarrantyPdfs}</Text>
        <ul class="stack">
          {#each shown.docs as d (d.id)}
            <li><Card tone="inset" padding="none" selected={d.id === pickedId}>
              <ListRow title={d.title} onclick={() => (selectedId = d.id)}>
                {#snippet below()}
                  {#if d.status === 'verified'}
                    <Text variant="caption" tone="muted" mono><NumberSafeText text="{fileName(d.url)}{d.pages ? ` · ${s.pages(d.pages)}` : ''}" /></Text>
                  {:else}
                    <Text variant="caption" tone="muted">{s.proposedBy} {view.proposers.get(d.proposedBy.id) ?? s.technician}</Text>
                  {/if}
                {/snippet}
                {#snippet trailing()}<Badge tone={docTone(d)}>{d.status === 'verified' ? s.verified : s.review}</Badge>{/snippet}
              </ListRow>
            </Card></li>
          {/each}
        </ul>
      </div>
    </Card>

    <Card label={s.fieldActions}>
      <div class="stack">
        <Text as="h2" variant="eyebrow">{s.fieldActions}</Text>
        {#if packId && !shown.actions.length}<Text as="p" variant="body" tone="muted">{s.noActions}</Text>{/if}
        <ul class="stack">
          {#each shown.actions as a (a.id)}
            {@const models = packModels(a, view.packs)}
            {@const quals = qualifications(a)}
            <li><Card tone="inset" padding="none" selected={a.id === pickedId}>
              <ListRow title="{actionCode(a)} · {a.title}" onclick={() => (selectedId = a.id)}>
                {#snippet below()}
                  {#if a.status === 'ai_draft'}
                    <Text variant="caption"><NumberSafeText text="{models} {s.page(a.source.pdfPage)}: “{a.source.quote}”{quals ? ` ${s.requires} ${quals}.` : ''}" /></Text>
                  {:else}
                    <Text variant="caption" tone="muted"><NumberSafeText text="{models} {s.page(a.source.pdfPage)}{quals ? ` · ${quals}` : ''} · {a.voidsWarranty ? s.voidsWarranty : s.keepsWarranty}" /></Text>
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
