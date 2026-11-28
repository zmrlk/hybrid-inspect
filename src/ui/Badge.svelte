<!--
  @component
  Short status label. Two forms:
  - `origin` set: AI source badge. The text comes only from `sourceLabel(origin)`, i.e. from the
    SDK's `inferenceSource` (or manual / demo fixture); a screen cannot write its own source text.
    `detail` adds measured facts such as time or bytes.
  - otherwise: state badge with a `tone` and text. Colour always comes with words.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { AiOrigin } from '../lib/contracts';
  import { sourceLabel } from '../lib/components/aiSource';
  import NumberSafeText from './NumberSafeText.svelte';
  import Icon from './Icon.svelte';

  type Tone = 'neutral' | 'success' | 'attention' | 'danger' | 'solid';
  type Props = { mono?: boolean } & (
    { origin: AiOrigin; detail?: string; tone?: never; text?: never; children?: never }
    | ({ origin?: never; detail?: never; tone?: Tone } & (
      { text: string; children?: never } | { text?: never; children: Snippet }
    ))
  );

  let props: Props = $props();
</script>

{#if props.origin}
  <span class="badge ai" class:mono={props.mono}>
    <Icon name={props.origin === 'in_cloud' ? 'cloud' : props.origin === 'on_device' ? 'chip' : 'doc'} size={16} />
    {sourceLabel(props.origin)}{#if props.detail}<span class="detail">{` · ${props.detail}`}</span>{/if}
  </span>
{:else}
  <span class="badge {props.tone ?? 'neutral'}" class:mono={props.mono} class:wrap={props.text !== undefined}>
    {#if props.text !== undefined}<span><NumberSafeText text={props.text} /></span>{:else}{@render props.children()}{/if}
  </span>
{/if}

<style>
  .badge { display: inline-flex; align-items: center; gap: var(--rb-s-1); min-height: 24px; padding: 0 var(--rb-s-2); border-radius: var(--rb-r-pill); font: var(--rb-t-caption); white-space: nowrap; }
  .wrap { max-width: 100%; min-width: 0; white-space: normal; overflow-wrap: anywhere; }
  .neutral { background: var(--rb-action-soft); color: var(--rb-ink); }
  .solid { background: var(--rb-redact); color: var(--rb-on-redact); font-weight: 600; }
  .success { background: var(--rb-ok-bg); color: var(--rb-ok); }
  .attention { background: var(--rb-warn-bg); color: var(--rb-warn); }
  .danger { background: var(--rb-stop-bg); color: var(--rb-stop); }
  .ai { padding: var(--rb-s-1) var(--rb-s-2); border: 1px solid var(--rb-line-strong); font-weight: 600; background: var(--rb-ai-bg); color: var(--rb-ai); }
  .mono { font-family: var(--rb-font-mono); font-variant-numeric: tabular-nums; }
  .detail { font-variant-numeric: tabular-nums; }
</style>
