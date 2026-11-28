<script lang="ts">
  import type { Draft, DraftStatus } from '../../lib/drafts';

  let { drafts, onresume, ondelete }: {
    drafts: Draft[];
    onresume: (draft: Draft) => void;
    ondelete: (draft: Draft) => void;
  } = $props();

  const STATUS: Record<DraftStatus, { tone: string; label: string }> = {
    pending: { tone: 'attention', label: 'Waiting to send' },
    sent: { tone: 'success', label: 'Sent' },
    failed: { tone: 'danger', label: 'Send failed' },
  };
  const when = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
</script>

<section class="drafts" aria-labelledby="drafts-title">
  <h2 id="drafts-title" class="label">Saved drafts</h2>
  <ul>
    {#each drafts as d (d.id)}
      <li>
        <div class="main">
          <span class="name">{d.card.equipment ?? 'Untitled card'}</span>
          <span class="meta num">{when.format(new Date(d.createdAt))}</span>
        </div>
        <span class="tag {STATUS[d.status].tone}">{STATUS[d.status].label}</span>
        <div class="actions">
          {#if d.status !== 'sent'}<button class="btn" onclick={() => onresume(d)}>Resume</button>{/if}
          <button class="btn link" onclick={() => ondelete(d)} aria-label={`Delete draft ${d.card.equipment ?? ''}`}>Delete</button>
        </div>
      </li>
    {/each}
  </ul>
</section>

<style>
  .drafts { display: grid; gap: 8px; }
  ul { list-style: none; margin: 0; padding: 0; }
  li { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding: 8px 0; border-bottom: 1px solid var(--k-lineSubtle); }
  .main { display: grid; flex: 1 1 160px; min-width: 0; }
  .name { font: var(--t-ui); overflow-wrap: anywhere; }
  .meta { font: var(--t-small); color: var(--k-textMuted); }
  .num { font-variant-numeric: tabular-nums; }
  .actions { display: flex; gap: 4px; }
</style>
