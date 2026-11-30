<!--
  @component
  Progress through the steps of a case (Arrive, Capture, Check, Decision, Close) as dots on a
  line, like a boarding pass. The current step is a larger dot; `stop` colours it as a hard stop.
  `tone="dark"` is for the dark case card. Names are always visible; `aria-current="step"`
  marks the current one for assistive technology.
-->
<script lang="ts">
  import { t } from '../lib/i18n/index.svelte';
  import type { StepState } from './types';

  type Props = {
    steps: { label: string; state: StepState; href?: string }[];
    tone?: 'light' | 'dark';
    stop?: boolean;
    label?: string;
    /** Accepted for compatibility with the first API; step names are always shown now. */
    labels?: boolean;
  };

  let { steps, tone = 'light', stop = false, label }: Props = $props();
</script>

<ol class="stepper {tone}" class:stop aria-label={label ?? t('ui.stepper.label')}>
  {#each steps as step (step.label)}
    <li class={step.state} aria-current={step.state === 'current' ? 'step' : undefined}>
      <span class="dot" aria-hidden="true"></span>
      <span class="name">{#if step.href}<a href={step.href}>{step.label}</a>{:else}{step.label}{/if}<span class="visually-hidden">{step.state === 'done' ? t('ui.stepper.done') : ''}</span></span>
    </li>
  {/each}
</ol>

<style>
  .stepper { font: var(--rb-t-caption); list-style: none; margin: 0; padding: 0; display: grid; grid-auto-flow: column; min-width: 0; grid-auto-columns: minmax(max-content, 1fr); }
  li { position: relative; display: grid; justify-items: center; gap: var(--rb-s-2); min-width: 0; }
  li::before { content: ''; position: absolute; top: 7px; left: -50%; width: 100%; height: 2px; background: var(--line); }
  li:first-child::before { display: none; }
  li.done::before, li.current::before { background: var(--ink); }
  .dot { position: relative; z-index: 1; width: 12px; height: 12px; margin-top: 2px; border-radius: 50%; background: var(--line); }
  .done .dot { background: var(--ink); }
  .current .dot { width: 16px; height: 16px; margin-top: 0; border-radius: var(--rb-s-1); box-shadow: 0 0 0 var(--rb-s-1) var(--line); background: var(--ink); }
  .stop .current .dot { background: var(--stop); }
  /* Names never break inside a word: a column is at least as wide as its name plus a gap to the next one. */
  .name { font: var(--rb-t-caption); color: var(--muted); text-align: center; white-space: nowrap; padding-inline: 2px; }
  .name:has(a) { padding-inline: 0; }
  .current .name { color: var(--ink); }
  .light { --ink: var(--rb-ink); --muted: var(--rb-ink-muted); --line: var(--rb-line); --stop: var(--rb-stop); }
  .dark { --ink: var(--rb-on-dark); --muted: var(--rb-on-dark-muted); --line: var(--rb-line-dark); --stop: var(--rb-stop-on-dark); }
  .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  a { display: inline-grid; place-items: center; min-height: var(--rb-hit-pointer); padding-inline: 2px; color: inherit; text-decoration: none; }
  @media (max-width: 760px) {
    .name:has(a), a { width: 100%; }
  }
  a:active { text-decoration: underline; }
  a:focus-visible { outline: 2px solid currentColor; outline-offset: 1px; }
</style>
