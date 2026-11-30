<script lang="ts">
  import { useApp } from '../../../app/context.svelte';
  import { Banner, Button, Card, ListRow } from '../../../ui';
  import { loadDirectory } from '../customers/directory';
  import type { LocalDevice } from '../customers/devices';
  import { s } from '../customers/strings';

  let { onchoose }: { onchoose: (device: LocalDevice) => Promise<void> } = $props();
  const app = useApp();
  let files = $state<ReturnType<typeof loadDirectory> | null>(null);
  let failed = $state(false);

  async function choose(device: LocalDevice) {
    try { await onchoose(device); }
    catch { failed = true; }
  }
</script>

{#if app.session.can('customer.local')}
  {#if files}
    {#await files}
      <p role="status">{s.opening}</p>
    {:then directory}
      <Card label={s.devices} padding="none">
        {#each directory.customers as customer (customer.id)}
          {#each directory.devices.filter(row => customer.deviceIds.includes(row.id)) as device (device.id)}
            <ListRow title={device.model} meta={[customer.name, device.serialNumber].filter(Boolean).join(' · ')}
              onclick={() => choose(device)} />
          {/each}
        {/each}
        {#if !directory.devices.length}<p>{s.noDevices}</p>{/if}
      </Card>
    {:catch}<Banner kind="attention" title={s.openFailed} />{/await}
    {#if failed}<Banner kind="attention" title={s.openFailed} />{/if}
    <Button variant="link" size="touch" onclick={() => files = null}>{s.cancel}</Button>
  {:else}
    <Button variant="link" size="touch" onclick={() => files = loadDirectory(app)}>{s.chooseDevice}</Button>
  {/if}
{/if}
