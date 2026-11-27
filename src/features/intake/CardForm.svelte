<script lang="ts">
  import { SEVERITIES, type ServiceCard, type Severity } from '../../lib/contracts';

  let {
    card = $bindable(),
    approved = $bindable(),
    blockedReason,
    emptyText = 'Not found',
    onapprove,
  }: {
    card: ServiceCard;
    approved: boolean;
    blockedReason: string | null;
    emptyText?: string;
    /** Rejects to refuse the approval; the caller shows why. */
    onapprove?: () => Promise<void>;
  } = $props();

  type TextKey = Exclude<keyof ServiceCard, 'severity'>;
  const FIELDS: { key: TextKey; label: string; multiline?: boolean; mono?: boolean }[] = [
    { key: 'equipment', label: 'Equipment' },
    { key: 'serialNumber', label: 'Serial number', mono: true },
    { key: 'symptom', label: 'Symptom', multiline: true },
    { key: 'workDone', label: 'Work done', multiline: true },
    { key: 'nextStep', label: 'Next step', multiline: true },
  ];

  let invalidated = $state(false);

  // Any edit voids the approval: the cloud may only receive exactly what the user approved.
  let revision = 0;

  function edit(patch: Partial<ServiceCard>) {
    revision++;
    card = { ...card, ...patch };
    if (approved) invalidated = true;
    approved = false;
  }

  let busy = $state(false);

  // An edit made while the approval is still running must not be approved with it.
  async function approve() {
    const approving = revision;
    busy = true;
    try {
      await onapprove?.();
      if (approving !== revision) return;
      approved = true;
      invalidated = false;
    } catch {
      approved = false;
    } finally {
      busy = false;
    }
  }
</script>

<form class="card" onsubmit={(e) => { e.preventDefault(); approve(); }} aria-labelledby="card-title">
  <div class="head">
    <h2 id="card-title">Service card</h2>
    {#if approved}
      <span class="tag success">Approved</span>
    {:else}
      <span class="tag">Draft</span>
    {/if}
  </div>

  {#each FIELDS as f (f.key)}
    <label class="row">
      <span class="label">{f.label}</span>
      {#if f.multiline}
        <textarea class="field" rows="2" value={card[f.key] ?? ''} placeholder={emptyText} oninput={(e) => edit({ [f.key]: e.currentTarget.value || null })}></textarea>
      {:else}
        <input class="field" class:mono={f.mono} value={card[f.key] ?? ''} placeholder={emptyText} oninput={(e) => edit({ [f.key]: e.currentTarget.value || null })} />
      {/if}
    </label>
  {/each}

  <fieldset class="row">
    <legend class="label legend">Severity</legend>
    <div class="segments">
      {#each SEVERITIES as s (s)}
        <label class="segment" class:on={card.severity === s}>
          <input type="radio" name="severity" value={s} checked={card.severity === s} onchange={() => edit({ severity: s as Severity })} />
          {s[0] + s.slice(1).toLowerCase()}
        </label>
      {/each}
    </div>
  </fieldset>

  <div class="foot">
    {#if invalidated && !approved}
      <p class="hint" role="status">Changed after approval. Approve again before sending.</p>
    {:else if blockedReason}
      <p class="hint">{blockedReason}</p>
    {:else if approved}
      <p class="hint" role="status">Only this card and the masked photo can leave the device.</p>
    {/if}
    {#if !approved}
      <button class="btn primary" type="submit" disabled={busy || !!blockedReason}>Approve card</button>
    {/if}
  </div>
</form>

<style>
  .card { display: grid; gap: 16px; }
  .head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  h2 { font: var(--t-section); }
  .row { display: grid; gap: 4px; margin: 0; padding: 0; border: 0; min-width: 0; }
  .legend { padding: 0; margin-bottom: 4px; }
  .mono { font-variant-numeric: tabular-nums; letter-spacing: 0.02em; }
  .segments { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; padding: 4px; border-radius: var(--r-sm); background: var(--k-surfaceSubtle); border: 1px solid var(--k-lineSubtle); }
  .segment {
    position: relative;
    display: flex; align-items: center; justify-content: center;
    min-height: var(--hit);
    border-radius: var(--r-tag);
    font: var(--t-ui);
    color: var(--k-textMuted);
    cursor: pointer;
    transition: background-color var(--fast), color var(--fast);
  }
  .segment:active { background: var(--k-surfacePressed); }
  .segment.on { background: var(--k-surface); color: var(--k-text); box-shadow: var(--s-control); }
  .segment input { position: absolute; inset: 0; opacity: 0; margin: 0; cursor: pointer; }
  .segment:has(input:focus-visible) { outline: 2px solid var(--k-focus); outline-offset: 2px; }
  .foot { display: grid; gap: 12px; padding-top: 4px; }
  .hint { font: var(--t-small); color: var(--k-textMuted); }
  @media (hover: hover) and (pointer: fine) {
    .segment:hover:not(.on) { color: var(--k-text); }
  }
  @media (prefers-reduced-motion: reduce) {
    .segment { transition: none; }
  }
</style>
