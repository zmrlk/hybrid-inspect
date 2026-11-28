<script lang="ts">
  import type { DocCitation } from '../../../domain';

  let { citation, title }: { citation: DocCitation; title: string } = $props();
  const link = $derived(/^https?:\/\//i.test(citation.url)
    ? citation.url.split('#')[0] + (citation.pdfPage ? '#page=' + citation.pdfPage : '')
    : null);
  const reference = $derived(title + (citation.pdfPage ? ' · PDF page ' + citation.pdfPage : ''));
</script>

<blockquote>
  {citation.quote}
  <cite>
    {#if link}<a href={link} target="_blank" rel="noreferrer">{reference}</a>{:else}{reference}{/if}
  </cite>
</blockquote>
