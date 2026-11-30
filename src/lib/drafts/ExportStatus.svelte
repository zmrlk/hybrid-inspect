<script lang="ts">
  import { useApp } from '../../app/context.svelte';
  import { copy, flushExports, pendingIds, scopeOf, watchExports } from './approvedExports';
  import { cacheFieldCatalogue } from './fieldCatalogue';
  import { Badge, Button } from '../../ui';

  import { exportCount } from './exportCount.svelte';

  let { visible }: { visible: boolean } = $props();
  const app = useApp();
  let online = $state(navigator.onLine);
  let count = $state(0);
  let failed = $state(false);
  $effect(() => {
    const scope = scopeOf(app);
    const allowed = app.session.can('case.capture');
    let alive = true;
    count = 0;
    failed = false;
    if (!allowed) return;
    const refresh = async () => {
      online = navigator.onLine;
      try {
        const ids = await pendingIds(scope);
        if (!alive) return;
        count = ids.length;
        exportCount.set(scope, ids.length);
        if (count && navigator.onLine) await flushExports(app);
        if (alive) failed = false;
      } catch { if (alive) failed = true; }
    };
    const repo = app.repo;
    const technician = app.technicianId;
    const network = app.session.membership.networkId;
    const prepare = () => {
      if (navigator.onLine && technician && network) void cacheFieldCatalogue(repo, technician, network).catch(() => {});
    };
    prepare();
    window.addEventListener('online', prepare);
    const off = watchExports(scope, refresh);
    window.addEventListener('online', refresh);
    window.addEventListener('offline', refresh);
    void refresh();
    return () => {
      alive = false;
      off();
      window.removeEventListener('online', prepare);
      window.removeEventListener('online', refresh);
      window.removeEventListener('offline', refresh);
    };
  });
</script>

{#if visible}
  <div class="status" aria-live="polite">
    <Badge tone={online ? 'neutral' : 'attention'}>{online ? copy.connected : copy.disconnected}</Badge>
    {#if count}{copy.queued} ({count}){/if}
    {#if online && failed}<Button onclick={() => flushExports(app).catch(() => { failed = true; })}>{copy.retry}</Button>{/if}
  </div>
{/if}

<style>
  .status { max-width: 640px; margin-inline: auto; display: flex; align-items: center; flex-wrap: wrap; gap: var(--rb-s-2); padding-block: var(--rb-s-2); font: var(--rb-t-caption); }
</style>
