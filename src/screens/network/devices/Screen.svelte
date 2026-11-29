<script lang="ts">
  import { strings as s } from './strings';
  import { useApp } from '../../../app/context.svelte';
  import type { Device } from '../../../domain';
  import { Avatar, Badge, Button, Card, Field, ListRow, NumberSafeText, Text } from '../../../ui';
  import { day, deviceOfCase, findDevices, loadDeviceRecord, type DeviceRecord } from './deviceRecord';

  const app = useApp();
  const viewer = $derived({
    networkId: app.session.membership.networkId,
    permissions: app.session.role.permissions,
    technicianId: app.session.membership.technicianId,
  });

  let deviceId = $state<string | null>(null);
  let record = $state.raw<DeviceRecord | null>(null);
  let status = $state<'loading' | 'ready' | 'unavailable' | 'search'>('loading');
  let query = $state('');
  let results = $state<Device[]>([]);

  // Only the case's Device history link opens the case device; the menu entry opens the search.
  const caseLinked = () => new URLSearchParams(location.hash.split('?')[1] ?? '').get('from') === 'case';
  let fromCase = $state(caseLinked());
  $effect(() => {
    const sync = () => { fromCase = caseLinked(); };
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  });

  $effect(() => {
    let current = true;
    if (!fromCase) {
      const url = new URL(location.href);
      if (url.searchParams.has('case')) {
        url.searchParams.delete('case');
        history.replaceState(history.state, '', url);
      }
    }
    void (fromCase ? deviceOfCase(app.repo, app.activeCaseId) : Promise.resolve(null)).then(id => {
      if (!current) return;
      deviceId = id;
      if (!id) status = 'search';
    });
    return () => { current = false; };
  });

  $effect(() => {
    const id = deviceId;
    const scope = viewer;
    if (!id) return;
    let current = true;
    status = 'loading';
    loadDeviceRecord(app.repo, scope, id)
      .then(r => { if (current) { record = r; status = r ? 'ready' : 'unavailable'; } })
      .catch(() => { if (current) { record = null; status = 'unavailable'; } });
    return () => { current = false; };
  });

  $effect(() => {
    const q = query;
    const networkId = viewer.networkId;
    let current = true;
    findDevices(app.repo, networkId, q).then(r => { if (current) results = r; }, () => { if (current) results = []; });
    return () => { current = false; };
  });

  function caseLink(id: string) {
    const url = new URL(location.href);
    url.searchParams.set('case', id);
    url.hash = '/network/case';
    return url.href;
  }

  function openCase(event: MouseEvent, id: string) {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    app.openCase(id);
    location.hash = '/network/case';
  }

  function search() {
    deviceId = null;
    record = null;
    status = 'search';
  }

  const canCreate = $derived(app.session.can('workorder.create'));
  const canStock = $derived(app.session.can('parts.read'));
</script>

{#if status === 'loading'}
  <Text as="p" variant="body"><span role="status">{s.opening}</span></Text>
{:else if status === 'ready' && record}
  {@const { device, pack, history, stock } = record}
  {@const name = [pack?.manufacturer, device.model].filter(Boolean).join(' ')}
  {@const serialMatch = device.serialOnWarrantyCard === null ? null : device.serialOnWarrantyCard === device.serialNumber}
  <header class="top">
    <div class="title">
      <Button variant="link" icon="back" onclick={search}>{s.devicesTitle}</Button>
      <Text as="h1" variant="title">{name}</Text>
      <Badge tone="neutral" mono>{device.serialNumber}</Badge>
    </div>
    {#if canCreate}<Button variant="primary" href={`#/network/dispatch?device=${encodeURIComponent(device.id)}`}>{s.createOrder}</Button>{/if}
  </header>

  <div class="columns">
    <Card label={s.deviceTitle}>
      <div class="stack">
        <Text as="h2" variant="eyebrow">{s.deviceTitle}</Text>
        <Text as="p" variant="body"><Text variant="body" tone="muted">{s.modelLabel}</Text> <strong>{name}</strong></Text>
        <Text as="p" variant="body"><Text variant="body" tone="muted">{s.serialLabel}</Text> <Text variant="body" mono>{device.serialNumber}</Text>
          {#if serialMatch === true}<Badge tone="success">{s.serialMatch}</Badge>
          {:else if serialMatch === false}<Badge tone="attention">{s.cardSerial(device.serialOnWarrantyCard!)}</Badge>{/if}</Text>
        {#if device.commissionedAt}<Text as="p" variant="body"><Text variant="body" tone="muted">{s.commissionedLabel}</Text> {day(device.commissionedAt)}</Text>{/if}
        <Text as="p" variant="body"><Text variant="body" tone="muted">{s.warrantyLabel}</Text> {device.warrantyUntil ? day(device.warrantyUntil) : s.noWarranty}</Text>
        <Text as="p" variant="body"><Text variant="body" tone="muted">{s.ownerPrivacy}</Text> <Badge tone="neutral">{s.onPhone}</Badge></Text>
      </div>
    </Card>

    <Card label={s.historyTitle}>
      <div class="stack">
        <Text as="h2" variant="eyebrow">{s.historyCount(history.length)}</Text>
        {#if history.length === 0}
          <Text as="p" variant="body" tone="muted">{s.emptyHistory}</Text>
        {:else}
          <ol class="stack" aria-label={s.historyTitle}>
            {#each history as row, i (row.id)}
              <li class="entry">
                <Avatar initials={String(i + 1)} emphasis={i === 0} />
                <div class="grow">
                  <Card tone="inset">
                    <div class="stack">
                      <div class="row">
                        <Text as="p" variant="body"><strong>{day(row.at)} · {row.who}</strong></Text>
                        <Badge tone={row.tone}>{row.status}</Badge>
                      </div>
                      {#if row.text}<Text as="p" variant="body"><NumberSafeText text={row.text} /></Text>{/if}
                      {#if row.caseId}<span class="start"><Button variant="link" href={caseLink(row.caseId)}
                        onclick={event => openCase(event, row.caseId!)}>{row.caseLabel} →</Button></span>{/if}
                    </div>
                  </Card>
                </div>
              </li>
            {/each}
          </ol>
        {/if}
      </div>
    </Card>

    <Card label={s.packAndStock}>
      <div class="stack">
        {#if pack}
          <Card tone="inset">
            <div class="stack">
              <Text as="h2" variant="eyebrow">{s.packTitle}</Text>
              <Text as="p" variant="body"><strong>{s.packVersion(pack.manufacturer, pack.version)}</strong></Text>
              <span class="start"><Button variant="link" href="#/network/library">{s.openLibrary}</Button></span>
            </div>
          </Card>
        {/if}
        {#if canStock}<Card tone="inset">
          <div class="stack">
            <Text as="h2" variant="eyebrow">{s.stockTitle}</Text>
            {#if stock.length === 0}<Text as="p" variant="caption" tone="muted">{s.emptyStock}</Text>{/if}
            {#each stock as line (line.id)}
              <ListRow compact trailingStrong title="{line.partNumber} {line.name}">
                {#snippet trailing()}{line.qty}{/snippet}
              </ListRow>
            {/each}
          </div>
        </Card>{/if}
      </div>
    </Card>
  </div>
{:else}
  <header class="top">
    <Text as="h1" variant="title">{s.devicesTitle}</Text>
  </header>
  <div class="search stack">
    {#if status === 'unavailable'}<Text as="p" variant="body"><span role="status">{s.unavailable}</span></Text>{/if}
    <Field search label={s.serialSearch} placeholder={s.serialSearch} bind:value={query} />
    {#if query.trim() && results.length === 0}
      <Text as="p" variant="body" tone="muted"><span role="status">{s.noResults}</span></Text>
    {/if}
    {#if results.length > 0}
      <ul class="stack" aria-label={s.resultsTitle}>
        {#each results as d (d.id)}
          <li><ListRow title={d.model} meta={d.serialNumber} onclick={() => { deviceId = d.id; }} /></li>
        {/each}
      </ul>
    {/if}
  </div>
{/if}

<style>
  .top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--rb-s-3); margin-bottom: var(--rb-s-5); }
  .title { display: flex; flex-wrap: wrap; align-items: center; gap: var(--rb-s-3); min-width: 0; }
  .columns { display: grid; grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr) minmax(0, 1fr); gap: var(--rb-s-5); align-items: start; }
  .stack { display: grid; gap: var(--rb-s-3); margin: 0; padding: 0; list-style: none; }
  .row { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: var(--rb-s-2); }
  .entry { display: flex; align-items: flex-start; gap: var(--rb-s-3); }
  .grow { flex: 1 1 auto; min-width: 0; }
  .search { max-width: 560px; }
  .start { justify-self: start; }
  @media (max-width: 1100px) { .columns { grid-template-columns: minmax(0, 1fr); } }
</style>
