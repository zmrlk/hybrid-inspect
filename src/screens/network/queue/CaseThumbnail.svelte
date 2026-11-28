<script lang="ts">
  import type { Repository } from '../../../data/repository';

  let { repository, caseId, approvedHash }: { repository: Repository; caseId: string; approvedHash: string } = $props();
  let src = $state('');

  $effect(() => {
    const hash = approvedHash;
    let active = true;
    let url = '';
    src = '';
    repository.getCaseImage(caseId).then(image => {
      if (!active || !image || image.sha256 !== hash) return;
      url = URL.createObjectURL(new Blob([new Uint8Array(image.jpeg)], { type: 'image/jpeg' }));
      src = url;
    }).catch(() => { /* An unavailable approved image leaves the case text visible. */ });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  });
</script>

{#if src}<img {src} alt="" />{/if}

<style>
  img { width: var(--rb-hit-pointer); height: var(--rb-s-6); border-radius: var(--rb-r-sm); object-fit: cover; }
</style>
