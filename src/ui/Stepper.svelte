<!--
  @component
  Progress through the steps of a case (Arrive, Capture, Check, Approve, Decision, Close).
  Shown as a segmented bar; the ordered list underneath carries the names and `aria-current`
  for assistive technology. `labels` shows the names visibly (desktop).
-->
<script lang="ts">
  import type { StepState } from './types';

  let { steps, labels = false, label = 'Case progress' }: { steps: { label: string; state: StepState }[]; labels?: boolean; label?: string } = $props();
  const current = $derived(steps.findIndex((s) => s.state === 'current'));
</script>

<ol class="stepper" class:labels aria-label={label}>
  {#each steps as step (step.label)}
    <li class={step.state} aria-current={step.state === 'current' ? 'step' : undefined}>
      <span class="seg" aria-hidden="true"></span>
      <span class="name" class:visually-hidden={!labels}>{step.label}{step.state === 'done' ? ', done' : ''}</span>
    </li>
  {/each}
</ol>
{#if !labels && current >= 0}
  <p class="count">Step {current + 1} of {steps.length} · {steps[current].label}</p>
{/if}

<style>
  .stepper { list-style: none; margin: 0; padding: 0; display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: var(--rb-s-1); }
  li { display: grid; gap: var(--rb-s-2); min-width: 0; }
  .seg { height: 4px; border-radius: 2px; background: var(--rb-line-subtle); }
  .stepper { align-items: end; }
  .done .seg { background: var(--rb-ink-muted); }
  .current .seg { height: 8px; border-radius: 4px; background: var(--rb-ink); }
  .name { font: var(--rb-t-caption); color: var(--rb-ink-muted); overflow-wrap: anywhere; }
  .current .name { color: var(--rb-ink); }
  .count { margin-top: var(--rb-s-2); font: var(--rb-t-caption); color: var(--rb-ink-muted); }
  .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
</style>
