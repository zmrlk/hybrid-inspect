<script lang="ts">
  import { t } from '../lib/i18n/index.svelte';
  import Stepper from './Stepper.svelte';
  import Icon from './Icon.svelte';
  import type { IconName } from './icons';
  import type { StepState } from './types';

  type Action = { label: string; icon?: IconName; href?: string; onclick?: (event: MouseEvent) => void };

  type Props = {
    caseId: string; time: string; model: string; serial: string; symptom?: string;
    steps: { label: string; state: StepState; href?: string }[];
    tone?: 'success' | 'stop' | 'attention'; next?: string; href?: string;
    /** Up to two actions on the card; they sit above the whole-card link. */
    actions?: [Action] | [Action, Action];
  };
  let { caseId, time, model, serial, symptom, steps, tone = 'success', next, href, actions }: Props = $props();
</script>

<section class="pass {tone}" style:--step-count={steps.length} aria-label={t('ui.caseCard.label', caseId)}>
  <div class="meta"><span>{time} · {caseId}</span><span class="serial">{serial}</span></div>
  <strong class="model">{model}</strong>
  {#if symptom}<div class="symptom">{symptom}</div>{/if}
  <div class="track"><Stepper {steps} tone="dark" stop={tone === 'stop'} /></div>
  {#if next}
    <div class="next"><span><b>{t(tone === 'stop' ? 'ui.caseCard.stop' : tone === 'attention' ? 'ui.caseCard.check' : 'ui.caseCard.next')}</b> {next}</span><Icon name="chev" size={20} /></div>
  {/if}
  {#if actions?.length}
    <div class="actions">
      {#each actions.slice(0, 2) as action (action.label)}
        {#if action.href}
          <a class="action" href={action.href} onclick={action.onclick}>{#if action.icon}<Icon name={action.icon} size={20} />{/if}<span>{action.label}</span></a>
        {:else}
          <button class="action" type="button" onclick={action.onclick}>{#if action.icon}<Icon name={action.icon} size={20} />{/if}<span>{action.label}</span></button>
        {/if}
      {/each}
    </div>
  {/if}
  {#if href}<a class="open" {href} aria-label={t('ui.caseCard.open', caseId, model)}></a>{/if}
</section>

<style>
  .pass { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--rb-s-2); min-width: 0; padding: var(--rb-s-4) var(--rb-s-5); border-radius: var(--rb-r-xl); background: var(--rb-card-dark); color: var(--rb-on-dark); }
  .meta, .next { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-2); }
  .meta, .symptom { font: var(--rb-t-caption); color: var(--rb-on-dark-muted); }
  .meta { flex-wrap: wrap; }
  .serial, .symptom { font-family: var(--rb-font-mono); }
  .meta > span, .symptom, .next > span { min-width: 0; max-width: 100%; overflow-wrap: anywhere; }
  .serial { margin-inline-start: auto; }
  .next :global(svg) { flex: none; }
  @media (max-width: 760px) {
    .pass:has(.track :global(a)) {
      padding-inline: clamp(var(--rb-s-2), calc((100% - var(--step-count) * var(--rb-hit)) / 2), var(--rb-s-5));
    }
  }
  .model { font: var(--rb-t-title); letter-spacing: -.015em; overflow-wrap: anywhere; }
  .track { margin-top: var(--rb-s-2); }
  .track :global(a) { position: relative; z-index: 1; }
  .next { padding-top: var(--rb-s-3); margin-top: var(--rb-s-1); border-top: 1px dashed var(--rb-line-dark); font: var(--rb-t-body-strong); }
  b { color: var(--rb-ok-on-dark); }
  .stop b { color: var(--rb-stop-on-dark); }
  .attention b { color: var(--rb-warn-on-dark); }
  .actions { position: relative; z-index: 1; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 128px), 1fr)); gap: var(--rb-s-2); margin-top: var(--rb-s-2); }
  .action { display: inline-flex; align-items: center; justify-content: center; gap: var(--rb-s-2); min-height: var(--rb-hit-pointer); padding: var(--rb-s-2) var(--rb-s-4); border: 0; border-radius: var(--rb-r-pill); background: var(--rb-on-dark); color: var(--rb-card-dark); font: var(--rb-t-body-strong); text-align: center; text-decoration: none; overflow-wrap: anywhere; cursor: pointer; transition: background-color var(--rb-dur-fast) var(--rb-ease); }
  .action:active { background: var(--rb-on-dark-muted); }
  .action:focus-visible { outline: 2px solid var(--rb-on-dark); outline-offset: 2px; }
  @media (prefers-reduced-motion: reduce) { .action { transition: none; } }
  .open { position: absolute; inset: 0; border-radius: inherit; }
  .open:active { box-shadow: inset 0 0 0 2px var(--rb-on-dark-muted); }
  .open:focus-visible { outline: 2px solid var(--rb-focus); outline-offset: 2px; }
</style>
