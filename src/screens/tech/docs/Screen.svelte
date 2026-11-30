<script lang="ts">
  import { localCustomerNames } from '../customers/directory';
  import { privacyStrings } from '../../../lib/privacy/strings';
  import { contactKinds } from '../../../lib/privacy/payload';
  import { useApp } from '../../../app/context.svelte';
  import { askManual, createAskModel, loadPageTexts, type AskManualResult } from '../../../ai/ask-manual/answer';
  import { askExcerpt, createExcerptModel, SHORT_QUESTION } from '../../../ai/ask-manual/excerpt';
  import type { DocLibraryEntry } from '../../../domain';
  import { Badge, Banner, Button, Card, CitationCard, Field, ListRow, SegmentedControl, Text } from '../../../ui';
  import { communityNotes, type CommunityResult } from './community';
  import { hostedUrl, pageHref, readCaseDocs, type CaseDocs } from './docs';
  import { strings as s } from './strings';

  const app = useApp();
  let current = $state.raw<CaseDocs | null>(null);
  let loading = $state(true);
  let failed = $state(false);
  let revision = $state(0);
  let community = $state.raw<CommunityResult | null>(null);

  let question = $state('');
  let docId = $state('');
  let asking = $state(false);
  let askError = $state<'directory' | 'model' | null>(null);
  let result = $state.raw<AskManualResult | null>(null);

  let directoryNames = $state.raw<string[]>([]);
  const customerNames = $derived([...directoryNames, ...(current?.contactNames ?? [])]);
  const questionBlocked = $derived(contactKinds(question, customerNames).length > 0);
  const selected = $derived(current?.library.find((d) => d.id === docId) ?? current?.library[0] ?? null);
  const kindLabel = (d: DocLibraryEntry) => s[`kind_${d.kind}`];
  const docMeta = (d: DocLibraryEntry) => [kindLabel(d), d.language.toUpperCase(), d.pages ? s.pages(d.pages) : null].filter(Boolean).join(' · ');
  const titleOf = (id: string | null) => current?.library.find(d => d.id === id)?.title ?? '';

  $effect(() => {
    app.activeCaseId;
    app.repo;
    revision;
    let stopped = false;
    loading = true;
    failed = false;
    current = null;
    question = '';
    docId = '';
    askError = null;
    community = null;
    result = null;
    directoryNames = [];
    localCustomerNames(app).then(names => {
      if (!stopped) directoryNames = names;
    }, () => { if (!stopped) askError = 'directory'; });
    readCaseDocs(app).then((value) => {
      if (stopped) return;
      current = value;
      if (value?.pack && !value.repairBlocked) {
        communityNotes({
          packId: value.pack.id, model: value.target?.model, errorCodes: value.errorCodes, symptom: value.symptom,
        }).then((notes) => { if (!stopped) community = notes; });
      }
    }, () => { if (!stopped) failed = true; })
      .finally(() => { if (!stopped) loading = false; });
    return () => { stopped = true; };
  });

  async function ask(wholePdf: boolean) {
    const entry = selected;
    const context = current;
    const target = context?.target;
    const q = question.trim();
    if (!entry || !target || !q || asking || questionBlocked || context.repairBlocked) return;
    const stillCurrent = () => current === context && selected?.id === entry.id && question.trim() === q;
    asking = true;
    askError = null;
    result = null;
    try {
      const local = await Promise.all([localCustomerNames(app), app.drafts.load(app.activeCaseId)]).catch(() => null);
      if (!stillCurrent()) return;
      if (!local) { askError = 'directory'; return; }
      const [freshNames, draft] = local;
      directoryNames = [...freshNames, draft?.site?.contactName ?? ''];
      const names = [...directoryNames, ...context.contactNames];
      if (contactKinds(q, names).length) return;
      if (wholePdf || q.length > SHORT_QUESTION) {
        // The cloud model reads the hosted copy; the citation keeps the local document link.
        const hosted = { ...entry, url: hostedUrl(entry.url) };
        const answer = await askManual({ question: q, customerNames: names, entry: hosted, target }, await createAskModel(), () => loadPageTexts(entry));
        if (stillCurrent()) result = { ...answer, docAnswer: { ...answer.docAnswer, citations: answer.docAnswer.citations.map((c) => ({ ...c, url: entry.url })) } };
      } else {
        const answer = await askExcerpt({ question: q, customerNames: names, entry, target, pages: await loadPageTexts(entry) }, await createExcerptModel());
        if (stillCurrent()) result = answer;
      }
    } catch {
      if (stillCurrent()) askError = 'model';
    } finally {
      asking = false;
    }
  }
</script>

<div class="docs">
  {#if loading}
    <p role="status">{s.loading}</p>
  {:else if failed}
    <Text as="h1" variant="title">{s.title}</Text>
    <Banner kind="stop" title={s.loadFailed} />
    <div class="controls"><Button variant="primary" size="touch" onclick={() => revision++}>{s.tryAgain}</Button></div>
  {:else if !current}
    <Text as="h1" variant="title">{s.title}</Text>
    <Banner kind="attention" title={s.noCase} />
    <div class="controls"><Button variant="primary" size="touch" href="#/tech/today">{s.backToToday}</Button></div>
  {:else}
    <header class="head">
      <Button variant="link" size="touch" href={current.visit ? "#/tech/case" : "#/tech/check"} icon="back">{current.visit ? s.backToCase : s.backToCheck}</Button>
      <Text as="h1" variant="title">{s.title}</Text>
      <Text as="p" variant="bodyStrong">{current.target ? `${current.target.manufacturer} ${current.target.model}` : current.model}</Text>
      <Text as="p" variant="caption" tone="muted">{s.reportedFault}: {current.symptom}</Text>
    </header>

    {#if current.conflictingModels.length}
      <Banner kind="stop" title={s.modelConflict(current.conflictingModels.join(' / '))} />
    {:else if !current.library.length}
      <Banner kind="attention" title={s.noPack} />
    {:else if !current.repairBlocked}
      <section class="block" aria-labelledby="ask-title">
        <Text as="h2" id="ask-title" variant="eyebrow">{s.askTitle}</Text>
        <Card>
          <div class="stack">
            {#if current.library.length > 1}
              <SegmentedControl label={s.document} options={current.library.map((d) => ({ value: d.id, label: kindLabel(d) }))}
                value={selected?.id ?? ''} onchange={(v) => { docId = v; result = null; }} />
            {/if}
            <Field label={s.question} bind:value={question} multiline hint={s.questionHint} error={questionBlocked ? privacyStrings.privateQuestion : undefined} />
            <div class="controls">
              <Button variant="primary" size="touch" disabled={asking || !question.trim() || questionBlocked} onclick={() => ask(false)}>{asking ? s.asking : s.ask}</Button>
              <Button variant="link" size="touch" disabled={asking || !question.trim() || questionBlocked} onclick={() => ask(true)}>{s.askWholePdf}</Button>
            </div>
          </div>
        </Card>
        {#if askError}<Banner kind="stop" title={askError === 'directory' ? privacyStrings.directoryUnavailable : s.askFailed} />{/if}
        {#if result}
          {@const answer = result.docAnswer}
          <div class="answer" aria-live="polite">
            {#if answer.origin === 'in_cloud' || answer.origin === 'on_device'}
              <Badge origin={answer.origin} detail={answer.ms ? `${answer.ms} ms` : undefined} />
            {/if}
            {#if answer.citations.length}
              {#each answer.citations as c (c.quote)}
                <CitationCard title={titleOf(c.docId)} page={c.pdfPage ?? '—'} quote={c.quote} href={pageHref(c.url, c.pdfPage)} />
              {/each}
            {:else}
              <Banner kind="attention" title={s.notFound}>{s.notFoundHint}</Banner>
            {/if}
          </div>
        {/if}
      </section>
    {/if}

    <section class="block" aria-labelledby="check-title">
      <Text as="h2" id="check-title" variant="eyebrow">{s.checkTitle}</Text>
      {#each current.stops as hit (hit.ruleId)}
        <Card tone="stop" accent="danger" label={hit.title}>
          <div class="stack">
            <Text as="h3" variant="bodyStrong">{hit.title}</Text>
            <Text as="p" variant="body">{hit.message}</Text>
            {#if hit.citation}
              <CitationCard title={hit.citation.title} page={hit.citation.pdfPage} quote={hit.citation.quote}
                href={pageHref(hit.citation.url, hit.citation.pdfPage)} />
            {/if}
          </div>
        </Card>
      {/each}
      {#each current.checks as check (check.key)}
        <Card label={check.title}>
          <div class="stack">
            <Text as="h3" variant="bodyStrong">{check.title}</Text>
            <CitationCard title={titleOf(check.docId)} page={check.source.pdfPage} quote={check.source.quote}
              href={pageHref(check.url, check.source.pdfPage)} />
          </div>
        </Card>
      {/each}
      {#if current.repairBlocked && !current.stops.length && !current.conflictingModels.length}<Banner kind="stop" title={s.reviewRules} />
      {:else if !current.repairBlocked && !current.stops.length}<Text as="p" variant="body" tone="muted">{s.noStops}</Text>{/if}
    </section>

    {#if !current.repairBlocked}
      <section class="block" aria-labelledby="do-title">
        <Text as="h2" id="do-title" variant="eyebrow">{s.doTitle}</Text>
        {#each current.actions as action (action.id)}
          <Card label={action.title}>
            <div class="stack">
              <div class="row">
                <Text as="h3" variant="bodyStrong">{action.displayCode ? `${action.displayCode} · ` : ''}{action.title}</Text>
                {#if action.id === current.visit?.shared?.decision?.fieldActionId}<Badge tone="success" text={s.chosen} />{/if}
              </div>
              <CitationCard title={titleOf(action.source.docId)} page={action.source.pdfPage ?? '—'} quote={action.source.quote}
                href={pageHref(action.source.url, action.source.pdfPage)} />
            </div>
          </Card>
        {:else}
          <Text as="p" variant="body" tone="muted">{s.noActions}</Text>
        {/each}
      </section>
    {/if}

    {#if current.library.length}
      <section class="block" aria-labelledby="docs-title">
        <Text as="h2" id="docs-title" variant="eyebrow">{s.documentsTitle}</Text>
        <Card padding="none">
          <ul aria-labelledby="docs-title">
            {#each current.library as doc (doc.id)}<li><ListRow title={doc.title} meta={docMeta(doc)} href={pageHref(doc.url, null)} /></li>{/each}
          </ul>
        </Card>
      </section>
    {/if}

    {#if current.outside.length}
      <section class="block" aria-labelledby="outside-title">
        <Text as="h2" id="outside-title" variant="eyebrow">{s.outsideTitle}</Text>
        <Text as="p" variant="caption" tone="muted">{s.outsideHint}</Text>
        <Card padding="none">
          <ul aria-labelledby="outside-title">
            {#each current.outside as doc (doc.id)}
              <li>
                <ListRow title={doc.title} meta={docMeta(doc)} href={pageHref(doc.url, null)}>
                  {#snippet trailing()}<Badge tone="attention" text={s.notVerified} />{/snippet}
                </ListRow>
              </li>
            {/each}
          </ul>
        </Card>
      </section>
    {/if}

    {#if current.pack && !current.repairBlocked}
      <section class="block" aria-labelledby="community-title">
        <Text as="h2" id="community-title" variant="eyebrow">{s.communityTitle}</Text>
        <Text as="p" variant="caption" tone="muted">{s.communityHint}</Text>
        {#if community?.notes.length}
          {#each community.notes as note (note.post.id)}
            <Card accent="info" label={note.post.title}>
              <div class="stack">
                <Badge tone="attention" text={s.unverified} />
                <Text as="h3" variant="bodyStrong">{note.post.title}</Text>
                <Text as="p" variant="body">{note.post.body}</Text>
                <Text as="p" variant="caption" tone="muted">{[note.post.author.handle, ...note.matched.errorCodes, s.votes(note.post.helpfulVotes)].join(' · ')}</Text>
              </div>
            </Card>
          {/each}
        {:else if community}
          <Text as="p" variant="body" tone="muted">{community.error ? s.communityUnavailable : s.noCommunity}</Text>
        {/if}
      </section>
    {/if}
  {/if}
</div>

<style>
  .docs { display: grid; align-content: start; gap: var(--rb-s-6); min-width: 0; max-width: 64ch; margin-inline: auto; }
  .head, .block, .stack, .answer { display: grid; gap: var(--rb-s-3); min-width: 0; }
  .head { gap: var(--rb-s-2); justify-items: start; }
  .row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--rb-s-2); }
  .controls { display: flex; flex-wrap: wrap; gap: var(--rb-s-2); }
  ul { display: grid; margin: 0; padding: 0; list-style: none; }
</style>
