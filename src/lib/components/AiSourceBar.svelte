<script lang="ts">
  import type { AiRun } from '../contracts';
  import { bytesLabel, sourceLabel } from './aiSource';

  let { step, run }: { step: string; run: Pick<AiRun<unknown>, 'origin' | 'ms'> & { bytesSent?: number } } = $props();

  let bytes = $derived(bytesLabel(run.origin, run.bytesSent));
</script>

<div class="bar" data-origin={run.origin}>
  <span class="step">{step}</span>
  <span class="tag" class:success={run.origin === 'on_device'} class:info={run.origin === 'in_cloud'}>{sourceLabel(run.origin)}</span>
  <span class="meta num">{run.ms} ms{bytes ? ` · ${bytes}` : ''}</span>
</div>

<style>
  .bar { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; font: var(--t-small); }
  .step { color: var(--k-textSecondary); font-weight: 500; min-width: 160px; }
  .meta { color: var(--k-textMuted); }
  .num { font-variant-numeric: tabular-nums; }
  .tag.info { background: var(--k-infoBg); color: var(--k-infoText); }
</style>
