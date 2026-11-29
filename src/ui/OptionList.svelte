<!--
  @component
  Pick one of several options (search results, repair routes, parts) as cards in a radio group.
  Native radios keep arrow-key movement and announcements. `best` marks the recommended option
  with `bestLabel`; without it no option is marked. `metric` is caller-formatted text on the
  right, never cut; `metricTone` colours it and `tags` add short facts under the title.
-->
<script lang="ts">
  import { t } from '../lib/i18n/index.svelte';
  type Tone = 'neutral' | 'success' | 'attention' | 'stop';
  type Option = {
    value: string; title: string; detail?: string; metric?: string; metricDetail?: string; metricTone?: Tone;
    tags?: { text: string; tone?: Tone }[]; best?: boolean;
  };
  type Props = { label: string; options: Option[]; value?: string; onchange?: (value: string) => void; bestLabel?: string };
  let { label, options, value = $bindable(), onchange, bestLabel }: Props = $props();
  const name = $props.id();
</script>

<fieldset class="options">
  <legend class="visually-hidden">{label}</legend>
  {#each options as option (option.value)}
    <label class="option" class:selected={value === option.value}>
      <input class="radio" type="radio" {name} value={option.value} checked={value === option.value}
        onchange={() => { value = option.value; onchange?.(option.value); }} />
      <span class="body">
        <span class="title">{option.title}{#if option.best}<span class="best">{bestLabel ?? t('ui.optionList.best')}</span>{/if}</span>
        {#if option.detail}<span class="detail">{option.detail}</span>{/if}
        {#if option.tags?.length}
          <span class="tags">{#each option.tags as tag (tag.text)}<span class="tag {tag.tone ?? 'neutral'}">{tag.text}</span>{/each}</span>
        {/if}
      </span>
      {#if option.metric}
        <span class="metric">
          <span class="number">{option.metric}</span>
          {#if option.metricDetail}<span class="metric-detail {option.metricTone ?? 'neutral'}">{option.metricDetail}</span>{/if}
        </span>
      {/if}
    </label>
  {/each}
</fieldset>

<style>
  .options { container: options / inline-size; display: grid; gap: var(--rb-s-2); margin: 0; padding: 0; border: 0; min-width: 0; }
  .option {
    display: grid; grid-template-columns: var(--rb-s-5) minmax(0, 1fr) auto; gap: var(--rb-s-3); align-items: start;
    min-height: var(--rb-hit); padding: var(--rb-s-4); border-radius: var(--rb-r-md); background: var(--rb-surface);
    color: var(--rb-ink); cursor: pointer; transition: background-color var(--rb-dur-fast) var(--rb-ease);
  }
  .option:active { background: var(--rb-surface-strong); }
  .selected { background: var(--rb-bg); box-shadow: inset 0 0 0 2px var(--rb-ink); }
  .option:has(.radio:focus-visible) { outline: 2px solid var(--rb-focus); outline-offset: 2px; }
  .radio {
    appearance: none; width: var(--rb-s-5); height: var(--rb-s-5); margin: 0; border-radius: var(--rb-r-pill);
    box-shadow: inset 0 0 0 2px var(--rb-line-strong); background: var(--rb-bg); cursor: pointer;
  }
  .radio:checked { box-shadow: inset 0 0 0 7px var(--rb-ink); }
  .radio:focus-visible { outline: none; }
  .body, .metric { display: grid; gap: var(--rb-s-1); min-width: 0; }
  .title { display: flex; flex-wrap: wrap; align-items: center; gap: var(--rb-s-2); font: var(--rb-t-body-strong); overflow-wrap: anywhere; }
  .best { padding: 0 var(--rb-s-2); border-radius: var(--rb-r-pill); background: var(--rb-ink); color: var(--rb-bg); font: var(--rb-t-caption); }
  .detail { font: var(--rb-t-caption); color: var(--rb-ink-muted); overflow-wrap: anywhere; }
  .tags { display: flex; flex-wrap: wrap; gap: var(--rb-s-1); margin-top: var(--rb-s-1); }
  .tag { padding: 0 var(--rb-s-2); border-radius: var(--rb-r-pill); font: var(--rb-t-caption); background: var(--rb-action-soft); }
  .selected .tag.neutral { background: var(--rb-surface); }
  .metric { justify-items: end; text-align: end; }
  .number { font: var(--rb-t-title); letter-spacing: -.015em; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .metric-detail { font: var(--rb-t-caption); white-space: nowrap; color: var(--rb-ink-muted); }
  .success { background: var(--rb-ok-bg); color: var(--rb-ok); }
  .attention { background: var(--rb-warn-bg); color: var(--rb-warn); }
  .stop { background: var(--rb-stop-bg); color: var(--rb-stop); }
  .metric-detail.success, .metric-detail.attention, .metric-detail.stop { background: none; }
  .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  @container options (width < 360px) { .option { grid-template-columns: var(--rb-s-5) minmax(0, 1fr); } .metric { grid-column: 2; justify-items: start; text-align: start; } }
  @media (prefers-reduced-motion: reduce) { .option { transition: none; } }
</style>
