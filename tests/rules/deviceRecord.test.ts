import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  Timestamp, connectFirestoreEmulator, doc, getFirestore, setDoc, terminate, writeBatch, type Firestore,
} from 'firebase/firestore';
import { DEFAULT_ROLES, type RoleId } from '../../src/domain';
import { expandAccess } from '../../src/domain/access/roles';
import { createFirestoreRepository, type FirestoreRepository } from '../../src/data/firestore/repository';

// The network device record reads devices, device packs, work orders, visits, cases, part shipments,
// technicians, companies and part stock. The in-memory repository never applies the Firestore rules,
// so each network role runs the screen's loaders against the emulator here.
const PROJECT_ID = 'carnet-c6be0';
const DEMO = 'demo_device_record';
const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':');
const apps: FirebaseApp[] = [];
const repos: FirestoreRepository[] = [];

function client(uid: string): Firestore {
  const app = initializeApp({ projectId: PROJECT_ID, apiKey: 'emulator' }, `device-record-${apps.length}`);
  apps.push(app);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, host, Number(port), { mockUserToken: { sub: uid, user_id: uid } });
  return db;
}

const example = (name: string) =>
  JSON.parse(readFileSync(`contracts/examples/${name}.json`, 'utf8')) as Record<string, Record<string, unknown>[]>;
const net = example('network');
const ip = example('case-3-industrial-pump-stop');
const [device, pack, workOrder, visit, sharedCase, shipment, technician] =
  [ip.Device[0], ip.DevicePack[0], ip.WorkOrder[0], ip.Visit[0], ip.SharedCase[0], ip.PartShipment[0], ip.Technician[0]];
const FOREIGN = 'dev_ip_0003_other';

// The owner approves case_ip_0003 as tech_03, because the rules let only the case's own technician create it.
const OWNER = 'uid-dr-owner';
const OWNER_ROLES: RoleId[] = ['net_admin', 'tech_owner'];
const NETWORK_ROLES: RoleId[] = ['net_warranty', 'net_support', 'net_warehouse'];
const uidOf = (r: RoleId) => `uid-dr-${r}`;
const inMs = (ms: number) => Timestamp.fromMillis(Date.now() + ms);
const at = (db: Firestore, path: string) => doc(db, `demos/${DEMO}/${path}`);

function membership(uid: string, roleIds: RoleId[], technicianId: string | null, companyId: string | null, joinCode: string | null) {
  return { ...net.Membership[0], uid, ...expandAccess(roleIds), technicianId, companyId, grantedBy: null, joinCode };
}

const warehouseLine = {
  id: 'stock_wh_main_imp850', networkId: 'net_tavmelby', location: 'warehouse', ownerId: 'wh_main', partNumber: 'HX-IMP-850',
  name: 'Impeller HX-850', qty: 3, priceEur: 410, fits: ['HX-850'], updatedAt: '2026-11-28T08:00:00Z',
};

const repoOf = new Map<RoleId, FirestoreRepository>();
let deviceOfCase: typeof import('../../src/screens/network/devices/deviceRecord').deviceOfCase;
let findDevices: typeof import('../../src/screens/network/devices/deviceRecord').findDevices;
let loadDeviceRecord: typeof import('../../src/screens/network/devices/deviceRecord').loadDeviceRecord;
const viewerOf = (r: RoleId) => {
  const { permissions } = expandAccess([r]);
  return { networkId: 'net_tavmelby', permissions, technicianId: null };
};

beforeAll(async () => {
  // The device history imports the app's Firebase module, which reads the page address on load.
  vi.stubGlobal('location', { hostname: 'emulator', search: '', hash: '' });
  vi.stubEnv('VITE_RECAPTCHA_ENTERPRISE_SITE_KEY', '');
  ({ deviceOfCase, findDevices, loadDeviceRecord } = await import('../../src/screens/network/devices/deviceRecord'));

  const owner = client(OWNER);
  const b = writeBatch(owner);
  b.set(doc(owner, `demos/${DEMO}`), { ...net.Demo[0], id: DEMO, ownerUid: OWNER, expiresAt: inMs(3_600_000) });
  b.set(at(owner, `memberships/${OWNER}`), membership(OWNER, OWNER_ROLES, 'tech_03', 'co_tech_03', null));
  for (const role of DEFAULT_ROLES) b.set(at(owner, `roles/${role.id}`), role);
  b.set(at(owner, 'networks/net_tavmelby'), net.Network[0]);
  b.set(at(owner, 'networks/net_other'), { ...net.Network[0], id: 'net_other' });
  b.set(at(owner, 'companies/co_tech_03'), { ...net.Company[0], id: 'co_tech_03', name: 'CM Pump Works', ownerTechnicianId: 'tech_03' });
  b.set(at(owner, 'technicians/tech_03'), technician);
  b.set(at(owner, `devicePacks/${pack.id}`), pack);
  b.set(at(owner, `devices/${device.id}`), device);
  b.set(at(owner, `devices/${FOREIGN}`), { ...device, id: FOREIGN, networkId: 'net_other' });
  b.set(at(owner, `workOrders/${workOrder.id}`), workOrder);
  b.set(at(owner, `visits/${visit.id}`), visit);
  b.set(at(owner, `cases/${sharedCase.id}`), sharedCase);
  b.set(at(owner, `auditEvents/${sharedCase.id}__approved`), {
    ...ip.AuditEvent[0], id: `${sharedCase.id}__approved`, action: 'payload.approved', target: { kind: 'case', id: sharedCase.id },
    actor: { uid: OWNER, roleIds: OWNER_ROLES, technicianId: 'tech_03' }, before: null, after: 'approved',
  });
  b.set(at(owner, `partShipments/${shipment.id}`), { ...shipment, status: 'requested' });
  b.set(at(owner, `partStock/${warehouseLine.id}`), warehouseLine);
  for (const r of NETWORK_ROLES) {
    b.set(at(owner, `joinCodes/CODE_DR_${r}`), { roleIds: [r], technicianId: null, expiresAt: inMs(600_000), createdBy: OWNER });
  }
  await b.commit();

  for (const r of NETWORK_ROLES) {
    const db = client(uidOf(r));
    await setDoc(at(db, `memberships/${uidOf(r)}`), membership(uidOf(r), [r], null, null, `CODE_DR_${r}`));
    const repo = createFirestoreRepository(db, DEMO, uidOf(r));
    repos.push(repo);
    repoOf.set(r, repo);
  }
});

afterAll(async () => {
  repos.forEach((r) => r.close());
  await Promise.all(apps.map(async (app) => { await terminate(getFirestore(app)); await deleteApp(app); }));
});

describe('network device record in Firestore rules', () => {
  for (const r of ['net_warranty', 'net_support'] as RoleId[]) {
    it(`loads the record for ${r}, without the warehouse card`, async () => {
      const repo = repoOf.get(r)!;
      expect(await deviceOfCase(repo, sharedCase.id as string)).toBe(device.id);
      expect((await findDevices(repo, 'net_tavmelby', 'hx850-26-0186')).map((d) => d.id)).toEqual([device.id]);

      const record = (await loadDeviceRecord(repo, viewerOf(r), device.id as string))!;
      expect(record.pack?.id).toBe(pack.id);
      expect(record.history.map((h) => [h.who, h.status, h.caseId])).toEqual([
        ['CM Pump Works', 'STOP', sharedCase.id],
        ['Commissioned', 'OK', null],
      ]);
      expect(record.history[0].text).toContain('HX-IMP-850 requested');
      expect(record.stock).toEqual([]);
    });

    it(`gives ${r} nothing for the same serial number in another network`, async () => {
      expect(await loadDeviceRecord(repoOf.get(r)!, viewerOf(r), FOREIGN)).toBeNull();
    });

    // Control: a viewer that skipped the parts.read check would query part stock and fail the whole record.
    it(`denies ${r} the warehouse stock query`, async () => {
      const unchecked = { ...viewerOf(r), permissions: [...viewerOf(r).permissions, 'parts.read' as const] };
      await expect(loadDeviceRecord(repoOf.get(r)!, unchecked, device.id as string)).rejects.toMatchObject({ code: 'permission-denied' });
    });
  }

  it('shows the warehouse parts that fit the device to a role with parts.read', async () => {
    const record = (await loadDeviceRecord(repoOf.get('net_warehouse')!, viewerOf('net_warehouse'), device.id as string))!;
    expect(record.stock.map((s) => s.partNumber)).toEqual(['HX-IMP-850']);
    expect(record.history[0].caseId).toBe(sharedCase.id);
  });
});
