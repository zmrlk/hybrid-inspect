<!--
  @component
  One-line state of the whole screen with an optional action. Kinds:
  `offline` (cached work, nothing sent), `no-model` (no on-device model in this browser),
  `attention` (something is missing), `stop` (hard stop rule; announced as an alert),
  `info` (network request or AI note).
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  import type { IconName } from './icons';

  type Kind = 'offline' | 'no-model' | 'attention' | 'stop' | 'info';
  let { kind, title, children, action }: { kind: Kind; title: string; children?: Snippet; action?: Snippet } = $props();

  const icon: Record<Kind, IconName> = { offline: 'offline', 'no-model': 'chip', attention: 'alert', stop: 'alert', info: 'messages' };
</script>

<div class="banner {kind}" role={kind === 'stop' ? 'alert' : 'status'}>
  <Icon name={icon[kind]} size={20} />
  <div class="text">
    <strong>{title}</strong>
    {#if children}<span class="body">{@render children()}</span>{/if}
  </div>
  {#if action}<div class="action">{@render action()}</div>{/if}
</div>

<style>
  .banner { font: var(--rb-t-body); display: flex; align-items: flex-start; gap: var(--rb-s-3); padding: var(--rb-s-3) var(--rb-s-4); border-radius: var(--rb-r-md); background: var(--rb-surface); box-shadow: var(--rb-sh-card); }
  .text { flex: 1; min-width: 0; display: grid; gap: var(--rb-s-1); }
  strong { font: var(--rb-t-body-strong); }
  .body { font: var(--rb-t-body); color: var(--rb-ink-muted); }
  .action { flex: none; align-self: center; }
  .offline, .no-model { background: var(--rb-surface-strong); color: var(--rb-ink); box-shadow: none; }
  .attention { background: var(--rb-warn-bg); color: var(--rb-warn); box-shadow: none; }
  .attention .body, .offline .body, .no-model .body { color: inherit; }
  .stop, .info { border-radius: var(--rb-r-sm); }
  .stop { box-shadow: inset 4px 0 0 var(--rb-stop), var(--rb-sh-card); }
  .stop strong, .stop :global(.icon) { color: var(--rb-stop); }
  .info { box-shadow: inset 4px 0 0 var(--rb-ai), var(--rb-sh-card); }
  .info :global(.icon) { color: var(--rb-ai); }
</style>
