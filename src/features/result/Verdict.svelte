<script lang="ts">
  import type { AiRun, ServiceCard, WarrantyStatus, WarrantyVerdict } from '../../lib/contracts';

  let { run, card, pdfUrl, onrestart }: {
    run: AiRun<WarrantyVerdict>; card: ServiceCard | null; pdfUrl: string; onrestart: () => void;
  } = $props();

  const CARD_ROWS: [keyof ServiceCard, string][] = [
    ['equipment', 'Equipment'], ['serialNumber', 'Serial number'], ['workDone', 'Work done'], ['nextStep', 'Next step'],
  ];

  const STATUS: Record<WarrantyStatus, { tone: string; title: string }> = {
    COVERED: { tone: 'success', title: 'Covered by warranty' },
    NOT_COVERED: { tone: 'danger', title: 'Not covered' },
    NEEDS_REVIEW: { tone: 'attention', title: 'Needs a manager’s review' },
    INSUFFICIENT_EVIDENCE: { tone: 'attention', title: 'Not enough evidence yet' },
  };
  const eur = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' });

  let v = $derived(run.data);
  let status = $derived(STATUS[v.status]);
</script>

<article class="verdict" aria-labelledby="verdict-title">
  <header class="head tone-{status.tone}">
    <h2 id="verdict-title">{status.title}</h2>
    <p>{v.reason}</p>
  </header>

  <section aria-labelledby="why-title">
    <h3 id="why-title">Why this recommendation?</h3>
    {#if v.quote}
      <figure class="quote">
        <blockquote>“{v.quote}”</blockquote>
        <figcaption>
          Warranty terms{#if v.pdfPage}, <span class="num">page {v.pdfPage}</span>{/if}
          {#if v.pdfPage}
            · <a href={`${pdfUrl}#page=${v.pdfPage}`} target="_blank" rel="noopener">Open page {v.pdfPage}</a>
          {/if}
        </figcaption>
      </figure>
    {:else}
      <p class="hint">No clause of the warranty terms was cited. Treat this result as unconfirmed.</p>
    {/if}
  </section>

  {#if v.missingEvidence.length}
    <section aria-labelledby="needs-title" class="needs">
      <h3 id="needs-title">Needs evidence</h3>
      <ul>
        {#each v.missingEvidence as item, i (i)}<li>{item}</li>{/each}
      </ul>
    </section>
  {/if}

  <section aria-labelledby="parts-title">
    <h3 id="parts-title">Parts</h3>
    {#if v.parts.length}
      <ul class="parts">
        {#each v.parts as p (p.partNumber)}
          <li>
            <div class="part-main">
              <span class="part-name">{p.name}</span>
              <span class="part-no">{p.partNumber}</span>
            </div>
            <div class="part-meta">
              <span class="price num">{eur.format(p.priceEur)}</span>
              {#if p.inStock > 0}
                <span class="tag success num">{p.inStock} in stock</span>
              {:else}
                <span class="tag danger">Out of stock</span>
              {/if}
            </div>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="hint">No parts needed for this case.</p>
    {/if}
  </section>

  {#if v.repairSteps.length}
    <section aria-labelledby="steps-title">
      <h3 id="steps-title">Repair steps</h3>
      <ol class="steps">
        {#each v.repairSteps as step, i (i)}<li>{step}</li>{/each}
      </ol>
    </section>
  {/if}

  {#if card}
    <section aria-labelledby="card-summary-title">
      <h3 id="card-summary-title">Service card</h3>
      <dl class="card">
        {#each CARD_ROWS as [key, label] (key)}<dt>{label}</dt><dd>{card[key] ?? '—'}</dd>{/each}
      </dl>
    </section>
  {/if}

  <div class="actions">
    <button class="btn primary" onclick={() => window.print()}>Save report as PDF</button>
    <button class="btn link" onclick={onrestart}>Start a new inspection</button>
  </div>
</article>

<style>
  .verdict { display: grid; gap: 24px; }
  section { display: grid; gap: 8px; }
  h2 { font: var(--t-title); letter-spacing: -0.025em; }
  h3 { font: var(--t-section); }
  .head { display: grid; gap: 8px; padding: 16px; border-radius: var(--r-sm); }
  .tone-success { background: var(--k-successBg); color: var(--k-successText); }
  .tone-danger { background: var(--k-dangerBg); color: var(--k-dangerText); }
  .tone-attention { background: var(--k-attentionBg); color: var(--k-attentionText); }
  .num { font-variant-numeric: tabular-nums; }
  .hint { font: var(--t-small); color: var(--k-textMuted); }

  .quote { margin: 0; padding: 12px 16px; border-left: 4px solid var(--k-line); background: var(--k-surfaceSubtle); border-radius: 0 var(--r-sm) var(--r-sm) 0; display: grid; gap: 8px; }
  blockquote { margin: 0; font: var(--t-body); color: var(--k-text); }
  figcaption { font: var(--t-small); color: var(--k-textMuted); }
  figcaption a { color: var(--k-text); text-underline-offset: 4px; display: inline-block; min-height: 24px; }

  .needs ul, .steps { margin: 0; padding-left: 24px; display: grid; gap: 4px; }
  .needs { padding: 12px 16px; border-radius: var(--r-sm); background: var(--k-attentionBg); color: var(--k-attentionText); }

  .parts { list-style: none; margin: 0; padding: 0; }
  .parts li { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px 16px; padding: 12px 0; border-bottom: 1px solid var(--k-lineSubtle); }
  .parts li:first-child { padding-top: 0; }
  .part-main { display: grid; min-width: 0; flex: 1 1 200px; }
  .part-name { font: var(--t-ui); overflow-wrap: anywhere; }
  .part-no { font: var(--t-small); color: var(--k-textMuted); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
  .part-meta { display: flex; align-items: center; gap: 12px; flex-shrink: 0; }
  .price { font: var(--t-ui); font-weight: 600; white-space: nowrap; }

  .card { margin: 0; display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 4px 16px; }
  .card dt { font: var(--t-small); color: var(--k-textMuted); padding-top: 2px; }
  .card dd { margin: 0; overflow-wrap: anywhere; }
  .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .actions :global(.link) { padding-inline: 0; margin-left: 8px; }

  @media print {
    .actions, figcaption a { display: none; }
  }
</style>
