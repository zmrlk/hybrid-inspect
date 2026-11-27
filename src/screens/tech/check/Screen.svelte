<script lang="ts">
  import { onDestroy } from 'svelte';
  import { createMemoryRepository } from '../../../data/memory/memoryRepository';
  import { buildSeed } from '../../../data/memory/seed';
  import { openDraftStore } from '../../../lib/drafts/activeCaseDraft';
  import { Banner } from '../../../ui';
  import PhotoCheck from './PhotoCheck.svelte';

  const caseId = new URLSearchParams(location.search).get('case');
  const repository = createMemoryRepository('local', buildSeed());
  const opening = openDraftStore();
  onDestroy(() => {
    repository.close();
    void opening.then(store => store.close(), () => undefined);
  });
</script>

{#await opening}
  <h1>Check</h1>
  <p role="status">Opening the local draft…</p>
{:then store}
  <PhotoCheck {repository} {store} {caseId} />
{:catch}
  <h1>Check</h1>
  <Banner kind="stop" title="Local storage unavailable">Allow local storage and reopen Check to access this draft.</Banner>
{/await}
