import { describe, expect, it, vi } from 'vitest';
import { localSandbox } from '../../../../../src/app/context.svelte';
import { COLLECTIONS } from '../../../../../src/data/repository';
import { createCustomerScreen } from '../../../../../src/screens/tech/customers/customerScreen.svelte';
import { loadDirectory, localCustomerNames, updateDirectory, searchCustomers, type CustomerDirectory } from '../../../../../src/screens/tech/customers/directory';
import { fakeIndexedDb } from '../../../drafts/fakeIndexedDb';

function technician() {
  const { repo, demoId, uid } = localSandbox();
  return { repo, technicianId: 'tech_01', session: { demoId, uid, can: () => true } };
}

describe('local customer directory', () => {
  it('keeps namesakes, contacts, device warranties and visit histories separate across opens', async () => {
    const db = fakeIndexedDb();
    const app = technician();
    const get = vi.spyOn(app.repo, 'get');
    const directory = await loadDirectory(app, db);
    expect(get.mock.calls).toEqual([['dev_hp_0001'], ['dev_es_0002'], ['dev_ip_0003'], ['dev_0016'], ['dev_0017'], ['dev_0010']].map(([id]) => ['devices', id]));
    get.mockRejectedValue(new Error('No connection'));
    const reopened = await loadDirectory(app, db);
    expect(reopened).toEqual(directory);
    expect(get).toHaveBeenCalledTimes(6);
    const [first, second] = searchCustomers(reopened, ' HALDEN ');
    expect(first.id).not.toBe(second.id);
    expect(first.address).not.toBe(second.address);
    expect(first.history[0].visitId).toBe('visit_hp_0001');
    expect(second.history).toEqual([]);
    expect(searchCustomers(reopened, 'unreadable')).toEqual([second]);
    expect(reopened.devices.find((device) => first.deviceIds.includes(device.id))?.warrantyUntil).toBe('2029-03-14');
    expect(searchCustomers(reopened, 'no-such-serial')).toEqual([]);
    expect(Object.keys(COLLECTIONS)).not.toContain('customers');
  });

  it('never reads the demo or a remote repository for another member, sandbox or technician', async () => {
    const db = fakeIndexedDb();
    const app = technician();
    await loadDirectory(app, db);
    const get = vi.spyOn(app.repo, 'get');
    for (const scope of [
      { ...app, technicianId: 'tech_02' },
      { ...app, session: { ...app.session, uid: 'member' } },
      { ...app, session: { ...app.session, demoId: 'another_demo' } },
    ]) {
      expect(await loadDirectory(scope, db)).toEqual({ customers: [], devices: [] });
    }
    expect(get).not.toHaveBeenCalled();
  });

  it('reads current names only in the local scope without looking up devices for privacy checks', async () => {
    const db = fakeIndexedDb();
    const app = technician();
    const get = vi.spyOn(app.repo, 'get');
    expect(await localCustomerNames(app, db)).toContain('Halden Workshop (Ola Halden)');
    expect(get).not.toHaveBeenCalled();
    await updateDirectory(app, directory => ({ ...directory, customers: [{ ...directory.customers[0], name: 'Łucja Zorza' }] }), db);
    get.mockClear();
    expect(await localCustomerNames(app, db)).toEqual(['Łucja Zorza']);
    expect(await localCustomerNames({ ...app, session: { ...app.session, uid: 'other' } }, db)).toEqual([]);
    expect(get).not.toHaveBeenCalled();
  });

  it('requires a technician identity and customer permission before opening storage', async () => {
    const app = technician();
    const db = fakeIndexedDb();
    const open = vi.spyOn(db, 'open');
    await expect(loadDirectory({ ...app, technicianId: null }, db)).rejects.toThrow('access');
    await expect(loadDirectory({ ...app, session: { ...app.session, can: () => false } }, db)).rejects.toThrow('access');
    expect(open).not.toHaveBeenCalled();
  });

  it('can retry initialization after a failed device read', async () => {
    const app = technician();
    const db = fakeIndexedDb();
    vi.spyOn(app.repo, 'get').mockRejectedValueOnce(new Error('Read failed'));
    await expect(loadDirectory(app, db)).rejects.toThrow('Read failed');
    expect((await loadDirectory(app, db)).customers).toHaveLength(4);
  });
});

describe('customer screen transitions', () => {
  it('returns to the filtered list and retains a missing device reference in the details', async () => {
    const directory = await loadDirectory(technician(), fakeIndexedDb());
    directory.devices = [];
    const screen = createCustomerScreen(async () => directory);
    const list = await screen.listing;
    list.query = 'Ola';
    const [match] = list.matches;
    expect(list.matches).toHaveLength(1);
    list.select(match.id);
    expect(list.customer?.name).toBe('Halden Workshop (Ola Halden)');
    expect(list.devices).toEqual([{ id: 'dev_0010', details: undefined }]);
    list.showList();
    expect(list.customer).toBeUndefined();
    expect(list.query).toBe('Ola');
  });

  it('summarises each customer as contact, first device and warranty year or device count', async () => {
    const directory = await loadDirectory(technician(), fakeIndexedDb());
    const rows = (date: string) => createCustomerScreen(async () => directory, date).listing.then((list) => list.matches);
    const [mira, cafe, plant, ola] = await rows('2026-11-28');
    expect(mira).toMatchObject({ meta: '12 Example Lane · +00 555 0142 · AW-9 (AW9-25-1182)', tag: { tone: 'success', text: '2029' } });
    expect(cafe.meta).toBe('3 Sample Square · Back door · Duo 2 (BD2-24-0457)');
    expect(plant).toMatchObject({ meta: '1 Industry Road · HX-850 (HX850-26-0186)', tag: { tone: 'attention', text: '3 devices' } });
    expect(ola.tag).toBeNull();
    expect((await rows('2029-03-15'))[0].tag).toEqual({ tone: 'danger', text: '2029' });
  });

  it('loads a new list after a failed read', async () => {
    const read = vi.fn<() => Promise<CustomerDirectory>>()
      .mockRejectedValueOnce(new Error('Unavailable'))
      .mockResolvedValue({ customers: [], devices: [] });
    const screen = createCustomerScreen(read);
    await expect(screen.listing).rejects.toThrow('Unavailable');
    screen.retry();
    expect((await screen.listing).empty).toBe(true);
    expect(read).toHaveBeenCalledTimes(2);
  });
});
