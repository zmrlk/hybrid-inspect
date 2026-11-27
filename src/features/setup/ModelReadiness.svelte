<script lang="ts">
  import type { LocalModelStatus } from '../../lib/contracts';

  let {
    status,
    progress,
    error,
    onprepare,
  }: {
    status: LocalModelStatus | 'checking';
    progress: number | null;
    error: string;
    onprepare: () => void;
  } = $props();
</script>

<div class="readiness" class:ready={status === 'available'} role="status">
  {#if status === 'checking'}
    <p class="title">Checking the on-device model…</p>
  {:else if status === 'available'}
    <p class="title"><span class="dot" aria-hidden="true"></span>On-device model ready</p>
    <p class="hint">Photos are reviewed in this browser and never uploaded for the first check.</p>
  {:else if status === 'downloadable'}
    <p class="title">On-device model not downloaded yet</p>
    <p class="hint">Chrome downloads it once. Until then you can fill in the card manually or use the cloud.</p>
    <button class="btn" onclick={onprepare}>Download on-device model</button>
  {:else if status === 'downloading'}
    <p class="title">Downloading the on-device model…</p>
    {#if progress !== null}
      <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(progress * 100)} aria-label="Model download">
        <span style:transform={`scaleX(${progress})`}></span>
      </div>
      <p class="hint num">{Math.round(progress * 100)} %</p>
    {:else}
      <p class="hint">Chrome is still downloading it. Keep this tab open.</p>
    {/if}
  {:else}
    <p class="title">On-device model not available in this browser</p>
    <p class="hint">
      It needs desktop Chrome with <code>chrome://flags/#prompt-api-multimodal-input</code> and
      <code>chrome://flags/#prompt-api</code> set to Enabled, then a restart (older Chrome:
      <code>chrome://flags/#prompt-api-for-gemini-nano-multimodal-input</code>). Without it, fill in the card
      manually or review in the cloud with your consent.
    </p>
    <a class="more" href="#how-it-works">What you are missing</a>
  {/if}
  {#if error}
    <p class="error" role="alert">{error}</p>
  {/if}
</div>

<style>
  .readiness { display: grid; gap: 8px; padding: 12px 16px; border-radius: var(--r-sm); background: var(--k-surfaceSubtle); border: 1px solid var(--k-lineSubtle); justify-items: start; }
  .ready { background: none; border: 0; padding: 0; }
  .title { display: flex; align-items: center; gap: 8px; font: var(--t-ui); font-weight: 600; }
  .dot { width: 8px; height: 8px; border-radius: var(--r-pill); background: var(--k-successText); }
  .hint { font: var(--t-small); color: var(--k-textMuted); }
  .num { font-variant-numeric: tabular-nums; }
  code { font: var(--t-small); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; overflow-wrap: anywhere; }
  .bar { width: 100%; height: 8px; border-radius: var(--r-pill); background: var(--k-surfacePressed); overflow: hidden; }
  .bar span { display: block; height: 100%; background: var(--k-text); transform-origin: left; transition: transform var(--fast); }
  .more { display: inline-flex; align-items: center; min-height: var(--hit); font: var(--t-ui); color: var(--k-text); text-underline-offset: 4px; }
  .error { font: var(--t-small); color: var(--k-dangerText); }
  @media (prefers-reduced-motion: reduce) {
    .bar span { transition: none; }
  }
</style>
