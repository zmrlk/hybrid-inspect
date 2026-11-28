<!--
  @component
  Progress through the steps of a case (Arrive, Capture, Check, Decision, Close) as dots on a
  line, like a boarding pass. The current step is a larger dot; `stop` colours it as a hard stop.
  `tone="dark"` is for the dark case card. Names are always visible; `aria-current="step"`
  marks the current one for assistive technology.
-->
<script lang="ts">
  import type { StepState } from './types';

  type Props = {
    steps: { label: string; state: StepState }[];
    tone?: 'light' | 'dark';
    stop?: boolean;
    label?: string;
    /** Accepted for compatibility with the first API; step names are always shown now. */
    labels?: boolean;
  };

  let { steps, tone = 'light', stop = false, label = 'Case progress' }: Props = $props();
</script>

<ol class="stepper {tone}" class:stop aria-label={label}>
  {#each steps as step (step.label)}
    <li class={step.state} aria-current={step.state === 'current' ? 'step' : undefined}>
      <span class="dot" aria-hidden="true"></span>
      <span class="name">{step.label}<span class="visually-hidden">{step.state === 'done' ? ', done' : ''}</span></span>
    </li>
  {/each}
</ol>

<style>
  .stepper { font: var(--rb-t-caption); list-style: none; margin: 0; padding: 0; display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; }
  li { position: relative; display: grid; justify-items: center; gap: var(--rb-s-2); min-width: 0; }
  li::before { content: ''; position: absolute; top: 7px; left: -50%; width: 100%; height: 2px; background: var(--line); }
  li:first-child::before { display: none; }
  li.done::before, li.current::before { background: var(--ink); }
  .dot { position: relative; width: 12px; height: 12px; margin-top: 2px; border-radius: 50%; background: var(--line); }
  .done .dot { background: var(--ink); }
  .current .dot { width: 16px; height: 16px; margin-top: 0; background: var(--ink); }
  .stop .current .dot { background: var(--stop); }
  .name { font: var(--rb-t-caption); color: var(--muted); text-align: center; white-space: nowrap; }
  .current .name { color: var(--ink); }
  .light { --ink: var(--rb-ink); --muted: var(--rb-ink-muted); --line: var(--rb-line); --stop: var(--rb-stop); }
  .dark { --ink: var(--rb-on-dark); --muted: var(--rb-on-dark-muted); --line: var(--rb-line-dark); --stop: var(--rb-stop-on-dark); }
  .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
</style>
