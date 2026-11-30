<!-- @component A network reply laid out like the decision screen: STOP banner or action title, notes, then manual quotes. -->
<script lang="ts">
  import { Badge, Banner, CitationCard, NumberSafeText, Text } from '../../../ui';
  import { replyLines } from './replyText';
  import { strings as s } from './strings';

  let { text, sender = '' }: { text: string; sender?: string } = $props();
  const lines = $derived(replyLines(text));
  const stop = $derived(lines[0]?.kind === 'stop');
  const headline = $derived(stop && lines[1]?.kind === 'text' ? lines[1].text : '');
  const rest = $derived(lines.slice(stop ? (headline ? 2 : 1) : 0));
  const structured = $derived(lines.length > 1);
</script>

<div class="reply">
  {#if sender}<Text as="p" variant="caption" tone="muted">{sender}</Text>{/if}
  {#if stop}<Banner kind="stop" title={headline || 'STOP'} />{/if}
  {#each rest as line, i (i)}
    {#if line.kind === 'citation'}
      <CitationCard title={line.title} page={line.page} quote={line.quote} />
    {:else if line.kind === 'text' && line.text === s.requiresAuthorization}
      <div><Badge tone="attention">{line.text}</Badge></div>
    {:else if line.kind === 'text'}
      <Text as="p" variant={structured && i === 0 && !stop ? 'bodyStrong' : 'body'}><NumberSafeText text={line.text} /></Text>
    {/if}
  {/each}
</div>

<style>
  .reply { display: grid; gap: var(--rb-s-2); min-width: 0; }
</style>
