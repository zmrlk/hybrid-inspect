import { describe, expect, it, vi } from 'vitest';
import { localSandbox } from '../../../../../src/app/context.svelte';
import { COLLECTIONS } from '../../../../../src/data/repository';
import { loadDirectory, searchCustomers } from '../../../../../src/screens/tech/customers/directory';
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
    expect(get.mock.calls).toEqual([['devices', 'dev_hp_0001'], ['devices', 'dev_0010']]);
    get.mockRejectedValue(new Error('No connection'));
    const reopened = await loadDirectory(app, db);
    expect(reopened).toEqual(directory);
    expect(get).toHaveBeenCalledTimes(2);
    const [first, second] = searchCustomers(reopened, ' MEREVALE ');
    expect(first.id).not.toBe(second.id);
    expect(first.address).not.toBe(second.address);
    expect(first.history[0].visitId).toBe('visit_hp_0001');
    expect(second.history).toEqual([]);
    expect(searchCustomers(reopened, 'aw9-25-2210')).toEqual([second]);
    expect(reopened.devices.find((device) => first.deviceIds.includes(device.id))?.warrantyUntil).toBe('2028-03-31');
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
    expect((await loadDirectory(app, db)).customers).toHaveLength(2);
  });
});
