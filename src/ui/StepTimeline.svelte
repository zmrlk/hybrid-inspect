<!--
  @component
  Vertical steps with state and time: local AI steps, agent decisions, customer history.
  Each state has its own mark and a word. With `time` the right column shows the time and an
  optional `date`; without it the state word. The running step carries `aria-current="step"`.
-->
<script lang="ts">
  import { t } from '../lib/i18n/index.svelte';
  import Icon from './Icon.svelte';

  type State = 'done' | 'running' | 'waiting' | 'stop';
  type Step = { id: string; title: string; eyebrow?: string; state: State; time?: string; date?: string };
  let { label, items }: { label: string; items: Step[] } = $props();
  const words = { done: 'ui.stepTimeline.done', running: 'ui.stepTimeline.running', waiting: 'ui.stepTimeline.waiting', stop: 'ui.stepTimeline.stop' } as const;
</script>

{#if items.length}
  <ol class="steps" aria-label={label}>
    {#each items as item (item.id)}
      <li class={item.state} class:eyebrowed={!!item.eyebrow} aria-current={item.state === 'running' ? 'step' : undefined}>
        <span class="mark" aria-hidden="true">
          {#if item.state === 'done'}<Icon name="check" size={16} />{:else if item.state === 'stop'}<Icon name="x" size={16} />{/if}
        </span>
        <div class="text">
          {#if item.eyebrow}<span class="eyebrow">{item.eyebrow}</span>{/if}
          <span class="title">{item.title}</span>
        </div>
        <div class="side">
          {#if item.time}
            <span class="time">{item.time}</span>
            {#if item.date}<span class="date">{item.date}</span>{/if}
            <span class="visually-hidden">{t(words[item.state])}</span>
          {:else}
            <span class="word">{t(words[item.state])}</span>
          {/if}
        </div>
      </li>
    {/each}
  </ol>
{/if}

<style>
  .steps { list-style: none; margin: 0; padding: 0; display: grid; }
  li { --mark-top: 0px; position: relative; display: grid; grid-template-columns: var(--rb-s-5) minmax(0, 1fr) auto; gap: var(--rb-s-3); align-items: start; padding-bottom: var(--rb-s-4); }
  li:last-child { padding-bottom: 0; }
  li.eyebrowed { --mark-top: var(--rb-s-3); }
  /* The connector runs from below this mark to the next one. */
  li:not(:last-child)::before { content: ''; position: absolute; top: calc(var(--mark-top) + var(--rb-s-5) + var(--rb-s-1)); bottom: calc(var(--rb-s-1) - var(--rb-s-3)); left: calc(var(--rb-s-3) - 1px); width: 2px; background: var(--rb-line); }
  li.done:not(:last-child)::before { background: var(--rb-ink); }
  .mark { position: relative; z-index: 1; background: var(--rb-bg); display: grid; place-items: center; width: var(--rb-s-5); height: var(--rb-s-5); margin-top: var(--mark-top); border-radius: var(--rb-r-pill); box-shadow: inset 0 0 0 2px var(--rb-line-strong); color: var(--rb-bg); }
  .done .mark { background: var(--rb-ink); box-shadow: none; }
  .running .mark { box-shadow: inset 0 0 0 2px var(--rb-ink), inset 0 0 0 6px var(--rb-bg), inset 0 0 0 12px var(--rb-ink); }
  .stop .mark { background: var(--rb-stop); box-shadow: none; }
  .text, .side { display: grid; min-width: 0; }
  .side { justify-items: end; text-align: end; }
  .eyebrow, .date, .word { font: var(--rb-t-caption); color: var(--rb-ink-muted); }
  .title { font: var(--rb-t-body-strong); color: var(--rb-ink); overflow-wrap: anywhere; }
  .waiting .title { color: var(--rb-ink-muted); }
  .time { font: var(--rb-t-body-strong); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .side, .word { white-space: nowrap; }
  .running .word { color: var(--rb-ink); }
  .stop .word { color: var(--rb-stop); }
  .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
</style>
