<script lang="ts">
  let { tone, label, code, title, detail }: {
    tone: 'success' | 'stop' | 'attention' | 'neutral'; label: string; code?: string; title: string; detail?: string;
  } = $props();
</script>

<section class={tone} aria-label={label}>
  <div class="meta"><span>{label}</span>{#if code}<strong>{code}</strong>{/if}</div>
  <b class="title">{title}</b>
  {#if detail}<p>{detail}</p>{/if}
</section>

<style>
  section { display: grid; gap: var(--rb-s-2); padding: var(--rb-s-4); border-radius: var(--rb-r-lg); background: var(--fill); box-shadow: inset var(--rb-s-1) 0 0 var(--state); color: var(--rb-ink); }
  .success { --fill: var(--rb-ok-bg); --state: var(--rb-ok); }
  .stop { --fill: var(--rb-stop-bg); --state: var(--rb-stop); }
  .attention { --fill: var(--rb-warn-bg); --state: var(--rb-warn); }
  .neutral { --fill: var(--rb-surface); --state: var(--rb-ink); box-shadow: inset 0 0 0 1px var(--rb-line); }
  .meta { display: flex; justify-content: space-between; align-items: baseline; gap: var(--rb-s-2); font: var(--rb-t-caption); }
  strong { color: var(--state); font-family: var(--rb-font-mono); }
  .title { font: var(--rb-t-title); color: var(--state); }
  p { margin: 0; font: var(--rb-t-body-strong); }
</style>
