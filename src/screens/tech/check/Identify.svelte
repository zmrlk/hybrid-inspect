<script lang="ts">
  import type { DevicePack, FieldAction } from '../../../domain';
  import { cardStopInput } from '../../../rules/cardStop';
  import { evaluateStopRules, UnknownPackVersionError } from '../../../rules/stop';
  import { matchPack } from '../../../domain/packs/match';
  import type { AiOrigin, LocalModelStatus, ServiceCard } from '../../../lib/contracts';
  import { faultFromCode, actionCode, packActions, packForCard, packModels, pickFault, type FaultConfidence, type FaultSource } from '../../../ai/identify/fault';
  import { serialFromNameplate } from '../../../ai/identify/serial';
  import { Badge, Banner, Button, Card, CitationCard, FilePicker, ListRow, OptionList } from '../../../ui';
  import { strings as s } from './strings';
  import { strings as docsStrings } from '../docs/strings';
  import { pageHref, type CaseDocs } from '../docs/docs';
  import PartOffers from '../local-parts/PartOffers.svelte';
  import { demoPhotos } from '../customers/demoPhotos';

  let { card, packs, catalogue, photo, errorCode, model, busy, onsave, onedit }: {
    card: ServiceCard; packs: DevicePack[]; catalogue: CaseDocs | null | undefined; photo: Blob | null; errorCode: string | null;
    model: LocalModelStatus; busy: boolean;
    onsave: (card: ServiceCard, readOnDevice?: boolean) => Promise<void>; onedit: () => void;
  } = $props();

  const match = $derived(matchPack(packs, { model: card.equipment, serialNumber: card.serialNumber }));
  const pack = $derived(packForCard(match));
  const unknownModel = $derived(!!card.equipment?.trim() && match.status === 'needs_input' && match.reason === 'unknown_model');
  const stopMessage = $derived.by(() => {
    if (catalogue?.conflictingModels.length) return docsStrings.modelConflict(catalogue.conflictingModels.join(' / '));
    if (!pack) return null;
    try {
      return evaluateStopRules(cardStopInput(pack, card, errorCode)).nextStep
        ?? (catalogue === null || catalogue?.repairBlocked ? catalogue?.stops[0]?.message ?? s.unknownRules : null);
    } catch (error) {
      if (error instanceof UnknownPackVersionError) return s.unknownRules;
      throw error;
    }
  });
  const stopCitation = $derived(stopMessage ? catalogue?.stops.find(stop => stop.message === stopMessage)?.citation ?? null : null);
  const list = $derived(packActions(catalogue?.actions ?? [], stopMessage ? null : pack));
  const chosen = $derived(list.find(a => a.title === card.nextStep) ?? null);
  const byCode = $derived(faultFromCode(list, errorCode, card.symptom));
  let picked = $state<{ packId: string; actionId: string | null; confidence: FaultConfidence; origin: AiOrigin | null } | null>(null);
  let asking = $state(false);
  let serialOrigin = $state<AiOrigin | null>(null);
  let serialNote = $state('');
  let serialOff = $state(false);
  let reading = $state(false);
  let choosing = $state(false);
  let choice = $state<string | undefined>(undefined);
  let device = $state<string | undefined>(undefined);

  const suggestion = $derived.by((): { action: FieldAction; source: FaultSource; confidence: FaultConfidence | null } | null => {
    if (byCode) return { action: byCode, source: 'fault_code', confidence: null };
    const fromModel = picked?.packId === pack?.id && picked?.actionId ? list.find(a => a.id === picked!.actionId) : undefined;
    return fromModel ? { action: fromModel, source: 'on_device', confidence: picked!.confidence } : null;
  });
  const shown = $derived(chosen ?? suggestion?.action ?? null);

  // One on-device question per pack; a code match or a chosen fault needs none.
  $effect(() => {
    const target = pack;
    if (!list.length || stopMessage || !target || !photo || model !== 'available' || chosen || byCode || asking || picked?.packId === target.id) return;
    asking = true;
    const symptom = card.symptom ?? '';
    pickFault(photo, symptom, list)
      .then(run => { picked = { packId: target.id, origin: run.origin, ...run.data }; })
      .catch(() => { picked = { packId: target.id, origin: null, actionId: null, confidence: 'POSSIBLE' }; })
      .finally(() => { asking = false; });
  });

  async function useFault(action: FieldAction) {
    if (!list.some(item => item.id === action.id)) return;
    choosing = false;
    // The export gate needs a symptom; the chosen fault's manual code is what the technician sees on the device.
    await onsave({ ...card, nextStep: action.title, symptom: card.symptom?.trim() ? card.symptom : actionCode(action) ?? card.symptom });
  }

  async function addSerial(read: () => Promise<ServiceCard | null>, onDevice: boolean) {
    reading = true;
    serialNote = '';
    serialOrigin = null;
    serialOff = false;
    try {
      const next = await read();
      if (!next) { serialNote = s.serialUnread; return; }
      await onsave(next, onDevice);
      serialOff = matchPack(packs, { model: next.equipment, serialNumber: next.serialNumber }).status === 'needs_input';
      serialNote = s.serialAdded(next.serialNumber ?? '');
    } catch {
      serialNote = s.serialUnread;
    } finally {
      reading = false;
    }
  }

  const addNameplate = (file: File) => addSerial(() => serialFromNameplate(card, file, origin => { serialOrigin = origin; }), true);

  // Without a local model only the bundled photo of the same fictional model can fill the serial, from its fixture.
  const addDemoNameplate = () => addSerial(async () => {
    const equipment = card.equipment?.trim();
    const demo = equipment && (await demoPhotos()).find(photo => photo.serialNumber && photo.photoCheck === 'OK' && photo.equipment.includes(equipment));
    if (!demo) return null;
    serialOrigin = 'demo_fixture';
    return { ...card, serialNumber: demo.serialNumber };
  }, false);
</script>

{#if !card.serialNumber}
  <Card padding="md" label={s.serialToAdd}>
    <ListRow compact title={s.serialToAdd} meta={s.serialLater}>
      {#snippet trailing()}<Badge tone="attention">{s.toAdd}</Badge>{/snippet}
    </ListRow>
    {#if reading}<Banner kind="info" title={s.readingSerial} />{/if}
    <div class="links">
      {#if model === 'available'}
        <FilePicker accept="image/*" label={s.addNameplate} inputLabel={s.addNameplateInput} disabled={busy || reading} onpick={addNameplate} />
      {:else}
        <Button variant="link" size="touch" disabled={busy || reading} onclick={addDemoNameplate}>{s.demoNameplate}</Button>
      {/if}
      <Button variant="link" size="touch" disabled={busy || reading} onclick={onedit}>{s.enterSerial}</Button>
    </div>
  </Card>
{/if}
{#if serialNote}<Banner kind="info" title={serialNote}>{#if serialOrigin}<Badge origin={serialOrigin} />{/if}</Banner>{/if}
{#if serialOff}<Banner kind="attention" title={s.hintSerialMismatch} />{/if}

{#if !pack}
  <Card padding="md" label={s.deviceLabel}>
    <OptionList label={s.pickDevice} bind:value={device}
      options={packModels(packs).map(({ model: m, pack: p }) => ({ value: m, title: m, detail: p.manufacturer }))}
      onchange={value => onsave({ ...card, equipment: value })} />
    <ListRow compact title={s.pickDeviceHint} />
  </Card>
{/if}

<Card padding="md" label={s.faultLabel}>
  {#if stopMessage}
    <Banner kind="stop" title={stopMessage} />
    {#if stopCitation}
      <CitationCard title={stopCitation.title} page={stopCitation.pdfPage} quote={stopCitation.quote}
        href={pageHref(stopCitation.url, stopCitation.pdfPage)} />
    {/if}
  {:else if !pack}
    <ListRow compact title={unknownModel ? s.unknownPack : s.noPack} />
  {:else if catalogue === undefined}
    <ListRow compact title={docsStrings.loading} />
  {:else if shown && !choosing}
    <ListRow compact title={shown.title} meta={suggestion?.source === 'fault_code' && !chosen ? s.fromCode(actionCode(shown) ?? '') : undefined}>
      {#snippet trailing()}
        {#if chosen}<Badge origin="manual" />
        {:else if suggestion?.source === 'on_device' && picked?.origin}<Badge origin={picked.origin} detail={suggestion.confidence === 'LIKELY' ? s.likely : s.possible} />
        {:else}<Badge tone="success">{s.likely}</Badge>{/if}
      {/snippet}
    </ListRow>
    <CitationCard title={s.manual(pack.manufacturer, card.equipment ?? '')} page={shown.source.pdfPage ?? '–'} quote={shown.source.quote}
      href={pageHref(shown.source.url, shown.source.pdfPage)} />
    <PartOffers action={shown} />
    <div class="links">
      {#if !chosen}<Button variant="secondary" size="touch" disabled={busy} onclick={() => useFault(shown)}>{s.confirmFault}</Button>{/if}
      <Button variant="link" size="touch" disabled={busy} onclick={() => { choosing = true; choice = shown.id; }}>{s.otherFault}</Button>
    </div>
  {:else if !list.length}
    <ListRow compact title={docsStrings.noActions} />
  {:else if asking}
    <Banner kind="info" title={s.suggesting} />
  {:else}
    {#if !choosing}<ListRow compact title={s.noFault}>{#snippet trailing()}{#if picked?.packId === pack.id && picked.origin}<Badge origin={picked.origin} />{/if}{/snippet}</ListRow>{/if}
    <OptionList label={s.pickFault} bind:value={choice}
      options={list.map(a => ({ value: a.id, title: a.title, detail: s.page(a.source.pdfPage) + ' · ' + a.source.quote }))}
      onchange={value => { const action = list.find(a => a.id === value); if (action) void useFault(action); }} />
  {/if}
  {#if pack}
    <div class="links"><Button variant="link" size="touch" href="#/tech/docs">{s.whatToCheck}</Button></div>
  {/if}
</Card>

<style>
  .links { display: flex; justify-content: center; flex-wrap: wrap; gap: var(--rb-s-2); }
</style>
