<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { useApp } from '../../../app/context.svelte';
  import { packModels } from '../../../ai/identify/fault';
  import { canonicalModel, matchPack } from '../../../domain/packs/match';
  import { cleanSerial } from '../../../ai/identify/serial';
  import { readNameplate } from '../../../lib/ai/prompts/nameplate';
  import { localStatus } from '../../../lib/ai/local';
  import { Badge, Banner, Button, Card, Field, FilePicker, ListRow, OptionList, Text } from '../../../ui';
  import { demoFile, demoPhotos, type DemoPhoto } from './demoPhotos';
  import { updateDirectory } from './directory';
  import { fillCaseSerial, saveDevice, type LocalDevice } from './devices';
  import { s } from './strings';

  let { customerId, customerName, device, ondone, oncancel }: {
    customerId: string; customerName: string; device?: LocalDevice; ondone: () => void; oncancel: () => void;
  } = $props();
  const app = useApp();
  let models = $state.raw<ReturnType<typeof packModels>>([]);
  let catalogFailed = $state(false);
  // A device outside the demo packs keeps the typed brand and model and has no pack to check its serial against.
  const OTHER = 'other_model';
  let otherBrand = $state('');
  let otherModel = $state('');
  onMount(() => {
    app.repo.list('devicePacks').then(packs => {
      models = packModels(packs);
      if (device && !models.some(row => row.model === device.model)) {
        model = OTHER;
        otherModel = device.model;
        otherBrand = device.manufacturer ?? '';
      }
    }, () => { catalogFailed = true; });
  });
  let model = $state(untrack(() => device?.model ?? ''));
  let serial = $state(untrack(() => device?.serialNumber ?? ''));
  let origin = $state(untrack(() => device?.origin ?? 'manual'));
  let reading = $state(false);
  let saving = $state(false);
  const busy = $derived(reading || saving);
  let message = $state('');
  let changing = $state(false);
  const selected = $derived(models.find(row => row.model === model));
  const other = $derived(model === OTHER);
  const ready = $derived(!!selected || (other && !!otherModel.trim()));
  const serialMatch = $derived(selected && serial.trim() ? matchPack([selected.pack], { model, serialNumber: serial.trim() }) : null);
  const serialError = $derived(serialMatch?.status === 'needs_input' ? s.checkPlateSerial : undefined);

  async function read(photo: File, demo?: DemoPhoto) {
    reading = true;
    message = '';
    try {
      const result = await readNameplate(photo);
      const { model: observed, manufacturer } = result.data;
      const byModel = models.filter(({ pack, model }) => observed && canonicalModel(pack, observed) === model);
      const matches = byModel.length <= 1 ? byModel
        : byModel.filter(({ pack }) => manufacturer?.toLowerCase() === pack.manufacturer.toLowerCase());
      if (matches.length === 1) {
        model = matches[0].model;
        origin = result.origin;
      } else message = s.pickModel;
      serial = cleanSerial(result.data.serialNumber) ?? serial;
    } catch {
      // Without a local model only a bundled demo photo can fill the form, from its fixture.
      const row = demo && models.find(({ pack, model }) => pack.id === demo.packId && demo.equipment.includes(model));
      if (row) {
        model = row.model;
        serial = demo.serialNumber ?? serial;
        origin = 'demo_fixture';
      } else message = (await localStatus()) === 'unavailable' ? s.plateNeedsModel : s.pickModel;
    } finally { reading = false; }
  }

  async function readDemo() {
    try {
      const demo = (await demoPhotos()).find(photo => photo.serialNumber && photo.photoCheck === 'OK');
      if (!demo) throw new Error();
      await read(await demoFile(demo), demo);
    } catch { message = s.demoUnavailable; }
  }

  async function save() {
    if (busy || !ready || serialError) return;
    saving = true;
    try {
      const manufacturer = selected ? selected.pack.manufacturer : otherBrand.trim() || undefined;
      const name = selected ? model : otherModel.trim();
      const id = device?.id ?? 'local_device_' + crypto.randomUUID();
      await updateDirectory(app, directory => saveDevice(directory, customerId, {
        id, model: name, origin: selected ? origin : 'manual', manufacturer, serialNumber: serial.trim(), warrantyUntil: device?.warrantyUntil ?? null,
      }));
      if (device && !device.serialNumber && serial.trim()) await fillCaseSerial(app.drafts, app.activeCaseId, id, serial.trim());
      ondone();
    } catch { message = s.deviceSaveFailed; }
    finally { saving = false; }
  }
</script>

<header>
  <Text as="p" variant="caption" tone="muted">{customerName}</Text>
  <Text as="h2" variant="title">{device ? s.editDevice : s.addDevice}</Text>
</header>
<Card padding="none">
  <div class="photo">
    <FilePicker accept="image/*" label={s.platePhoto} disabled={busy || !models.length} onpick={file => read(file)} />
    <Button size="touch" variant="link" disabled={busy || !models.length} onclick={readDemo}>{s.demoPlate}</Button>
  </div>
</Card>
{#if reading}<p role="status">{s.readingPlate}</p>{/if}
{#if catalogFailed}<Banner kind="attention" title={s.openFailed} />{:else}
  {#if selected && !changing}
    <Card padding="none" label={s.model}>
      <ListRow title={selected.pack.manufacturer + ' ' + selected.model} label={s.model}>
        {#snippet trailing()}<Badge {origin} />{/snippet}
      </ListRow>
      <div class="photo"><Button size="touch" variant="link" disabled={busy} onclick={() => changing = true}>{s.changeModel}</Button></div>
    </Card>
  {:else}
    <OptionList label={s.pickModel} value={model}
      options={[...models.map(row => ({ value: row.model, title: row.model, detail: row.pack.manufacturer })), { value: OTHER, title: s.otherModel, detail: s.otherModelDetail }]}
      onchange={value => { if (busy) return; model = value; origin = 'manual'; message = ''; changing = false; }} />
    {#if other}
      <Field label={s.otherBrand} bind:value={otherBrand} disabled={busy} />
      <Field label={s.otherName} bind:value={otherModel} disabled={busy} />
    {/if}
    <Text as="p" variant="caption" tone="muted">{s.notListed}</Text>
  {/if}
{/if}
<Field label={s.serial} bind:value={serial} error={serialError} disabled={busy} />
{#if message}<Banner kind="info" title={message} />{/if}
<Button size="touch" variant="primary" disabled={busy || !ready || !!serialError} onclick={save}>{s.saveDevice}</Button>
<Button size="touch" variant="link" disabled={busy} onclick={oncancel}>{s.cancel}</Button>

<style>
  .photo { display: grid; gap: var(--rb-s-2); }
</style>
