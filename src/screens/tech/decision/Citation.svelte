<script lang="ts">
  import type { DocCitation } from '../../../domain';
  import { CitationCard } from '../../../ui';

  let { citation, title }: { citation: DocCitation; title: string } = $props();
  const href = $derived(/^https?:\/\//i.test(citation.url)
    ? citation.url.split('#')[0] + (citation.pdfPage ? '#page=' + citation.pdfPage : '')
    : undefined);
</script>

<CitationCard {title} page={citation.pdfPage ?? "—"} quote={citation.quote} {href} />
