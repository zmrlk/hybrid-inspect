<script lang="ts">
  import { untrack } from 'svelte';
  import { useApp } from '../../../app/context.svelte';
  import { packModels } from '../../../ai/identify/fault';
  import { canonicalModel } from '../../../domain/packs/match';
  import { cleanSerial } from '../../../ai/identify/serial';
  import { readNameplate } from '../../../lib/ai/prompts/nameplate';
  import { Badge, Banner, Button, Card, Field, FilePicker, Text } from '../../../ui';
  import { updateDirectory } from './directory';
  import { saveDevice, type LocalDevice } from './devices';
  import { s } from './strings';

  let { customerId, customerName, device, ondone, oncancel }: {
    customerId: string; customerName: string; device?: LocalDevice; ondone: () => void; oncancel: () => void;
  } = $props();
  const app = useApp();
  const catalog = app.repo.list('devicePacks').then(packModels);
  let model = $state(untrack(() => device?.model ?? ''));
  let serial = $state(untrack(() => device?.serialNumber ?? ''));
  let origin = $state(untrack(() => device?.origin ?? 'manual'));
  let reading = $state(false);
  let saving = $state(false);
  const busy = $derived(reading || saving);
  let message = $state('');

  async function read(photo: File) {
    reading = true;
    message = '';
    try {
      const result = await readNameplate(photo);
      const { model: observed, manufacturer } = result.data;
      const byModel = (await catalog).filter(({ pack, model }) => observed && canonicalModel(pack, observed) === model);
      const matches = byModel.length <= 1 ? byModel
        : byModel.filter(({ pack }) => manufacturer?.toLowerCase() === pack.manufacturer.toLowerCase());
      if (matches.length === 1) {
        model = matches[0].model;
        origin = result.origin;
      } else message = s.pickModel;
      serial = cleanSerial(result.data.serialNumber) ?? serial;
    } catch { message = s.pickModel; }
    finally { reading = false; }
  }

  async function save() {
    saving = true;
    try {
      const row = (await catalog).find(item => item.model === model);
      if (!row) throw new Error();
      await updateDirectory(app, directory => saveDevice(directory, customerId, {
        id: device?.id ?? 'local_device_' + crypto.randomUUID(), model, origin,
        manufacturer: row.pack.manufacturer, serialNumber: serial.trim(), warrantyUntil: device?.warrantyUntil ?? null,
      }));
      ondone();
    } catch { message = s.deviceSaveFailed; }
    finally { saving = false; }
  }
</script>

<header>
  <Text as="p" variant="caption" tone="muted">{customerName}</Text>
  <Text as="h2" variant="title">{device ? s.editDevice : s.addDevice}</Text>
</header>
<Card padding="none"><div class="photo"><FilePicker accept="image/*" label={s.platePhoto} disabled={busy} onpick={read} /></div></Card>
{#if reading}<p role="status">{s.readingPlate}</p>{/if}
{#await catalog then models}
  <label>{s.pickModel}
    <select bind:value={model} disabled={busy} onchange={() => { origin = 'manual'; message = ''; }}>
      <option value="">{s.pickModel}</option>
      {#each models as row}<option value={row.model}>{row.pack.manufacturer} · {row.model}</option>{/each}
    </select>
  </label>
{:catch}<Banner kind="attention" title={s.openFailed} />{/await}
{#if model}<div><Badge {origin} /></div>{/if}
<Field label={s.serial} bind:value={serial} disabled={busy} />
{#if message}<Banner kind="info" title={message} />{/if}
<Button size="touch" variant="primary" disabled={busy || !model} onclick={save}>{s.saveDevice}</Button>
<Button size="touch" variant="link" disabled={busy} onclick={oncancel}>{s.cancel}</Button>

<style>
  label { display: grid; gap: var(--rb-s-2); }
  .photo { display: grid; }
  select { min-height: var(--rb-hit); width: 100%; padding: var(--rb-s-2) var(--rb-s-3);
    font: var(--rb-t-lead); }
</style>
