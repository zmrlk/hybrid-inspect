import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  Timestamp, collection, connectFirestoreEmulator, doc, getDoc, getDocs, getFirestore, setDoc, terminate, updateDoc,
  writeBatch, type Firestore,
} from 'firebase/firestore';
import { DEFAULT_ROLES, PERMISSIONS, ROLE_IDS, type Permission, type RoleId } from '../../src/domain';
import { can } from '../../src/domain/access/can';
import { NETWORK_ONLY, expandAccess } from '../../src/domain/access/roles';

// Every role joins one sandbox and tries one operation per permission; the emulator's answer must
// equal the UI's `can()` for that role. The sandbox and uids are unique to this file.
const PROJECT_ID = 'carnet-c6be0';
const DEMO = 'demo_roles';
const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':');
const apps: FirebaseApp[] = [];

function client(uid: string): Firestore {
  const app = initializeApp({ projectId: PROJECT_ID, apiKey: 'emulator' }, `roles-${apps.length}`);
  apps.push(app);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, host, Number(port), { mockUserToken: { sub: uid, user_id: uid } });
  return db;
}

async function denied(op: Promise<unknown>): Promise<void> {
  await expect(op).rejects.toMatchObject({ code: 'permission-denied' });
}

/** true when the rules allow the operation, false when they deny it; any other error fails the test. */
async function allowed(op: Promise<unknown>): Promise<boolean> {
  try {
    await op;
    return true;
  } catch (e) {
    if ((e as { code?: string }).code === 'permission-denied') return false;
    throw e;
  }
}

const example = (name: string) =>
  JSON.parse(readFileSync(`contracts/examples/${name}.json`, 'utf8')) as Record<string, Record<string, unknown>[]>;
const net = example('network');
const hp = example('case-1-heat-pump-fix-on-site');
const ip = example('case-3-industrial-pump-stop');
const TECHNICIANS = [...hp.Technician, ...ip.Technician];

const inMs = (ms: number) => Timestamp.fromMillis(Date.now() + ms);
const OWNER = 'uid-r-owner';
const OWNER_ROLES: RoleId[] = ['net_admin', 'tech_owner'];
const uidOf = (r: RoleId) => `uid-r-${r}`;
const side = (r: RoleId) => DEFAULT_ROLES.find((x) => x.id === r)!.side;
/** Technician-side roles act as tech_03; network roles have no technician record. */
const techOf = (r: RoleId) => (side(r) === 'technician' ? 'tech_03' : null);
const companyOf = (techId: string | null) => (TECHNICIANS.find((t) => t.id === techId)?.companyId as string) ?? null;
const at = (db: Firestore, path: string) => doc(db, `demos/${DEMO}/${path}`);

function membership(uid: string, roleIds: RoleId[], technicianId: string | null, joinCode: string | null, grantedBy: string | null = null) {
  return {
    ...net.Membership[0], uid, ...expandAccess(roleIds), technicianId, companyId: companyOf(technicianId),
    grantedBy, joinCode,
  };
}

function audit(id: string, uid: string, action: string, target: { kind: string; id: string }, roleIds: RoleId[], technicianId: string | null) {
  return { ...ip.AuditEvent[0], id, action, target, actor: { uid, roleIds, technicianId } };
}

function approveCase(db: Firestore, uid: string, roleIds: RoleId[], caseId: string, technicianId: string | null) {
  const b = writeBatch(db);
  b.set(at(db, `cases/${caseId}`), { ...hp.SharedCase[0], id: caseId, technicianId: technicianId ?? 'tech_01' });
  b.set(at(db, `auditEvents/${caseId}__approved`), audit(`${caseId}__approved`, uid, 'payload.approved', { kind: 'case', id: caseId }, roleIds, technicianId));
  return b.commit();
}

const claim = (id: string, technicianId: string) =>
  ({ ...ip.WarrantyClaim[0], id, technicianId, status: 'draft', decision: null, infoRequests: [], history: [] });
const decision = (ip.WarrantyClaim[0] as { decision: object }).decision;
const fieldAction = hp.FieldAction[0];
const docEntry = hp.DocLibraryEntry[0];

type Probe = { name: string; allowedIf: Permission[]; run: (db: Firestore, r: RoleId) => Promise<unknown> };

/** One operation per permission; `allowedIf[0]` is the permission the probe stands for. */
const PROBES: Probe[] = [
  { name: 'approve own case', allowedIf: ['case.capture'], run: (db, r) => approveCase(db, uidOf(r), [r], `cap_${r}`, techOf(r)) },
  { name: 'read tech_03 case', allowedIf: ['case.read_own', 'case.read_network'], run: (db) => getDoc(at(db, 'cases/case_t03')) },
  { name: 'read tech_01 case', allowedIf: ['case.read_network'], run: (db) => getDoc(at(db, 'cases/case_hp_0001')) },
  {
    name: 'send message', allowedIf: ['message.send'],
    run: (db, r) => {
      const caseId = techOf(r) ? 'case_t03' : 'case_hp_0001';
      return setDoc(at(db, `cases/${caseId}/messages/m_${r}`), { ...net.Message[0], id: `m_${r}`, caseId, from: { role: r, id: techOf(r) ?? `${r}_01` } });
    },
  },
  { name: 'draft claim', allowedIf: ['claim.submit'], run: (db, r) => setDoc(at(db, `claims/cl_sub_${r}`), claim(`cl_sub_${r}`, techOf(r) ?? 'tech_01')) },
  {
    name: 'request claim info', allowedIf: ['claim.request_info'],
    run: (db, r) => updateDoc(at(db, `claims/cl_info_${r}`), { status: 'needs_info' }),
  },
  {
    name: 'decide claim', allowedIf: ['claim.decide'],
    run: (db, r) => {
      const b = writeBatch(db);
      b.update(at(db, `claims/cl_dec_${r}`), { status: 'accepted', decision });
      b.set(at(db, `auditEvents/cl_dec_${r}__decided`), audit(`cl_dec_${r}__decided`, uidOf(r), 'claim.decided', { kind: 'claim', id: `cl_dec_${r}` }, [r], techOf(r)));
      return b.commit();
    },
  },
  { name: 'create work order', allowedIf: ['workorder.create'], run: (db, r) => setDoc(at(db, `workOrders/wo_${r}`), { ...hp.WorkOrder[0], id: `wo_${r}` }) },
  { name: 'reassign work order', allowedIf: ['workorder.assign'], run: (db) => updateDoc(at(db, 'workOrders/wo_hp_0001'), { priority: 'high' }) },
  { name: 'plan visit', allowedIf: ['visit.plan'], run: (db, r) => setDoc(at(db, `visits/v_${r}`), { ...hp.Visit[0], id: `v_${r}` }) },
  { name: 'read stock', allowedIf: ['parts.read'], run: (db) => getDoc(at(db, 'partStock/s0')) },
  { name: 'write stock', allowedIf: ['parts.manage'], run: (db, r) => setDoc(at(db, `partStock/p_${r}`), stock(`p_${r}`)) },
  {
    name: 'ship part to tech_01', allowedIf: ['shipment.create'],
    run: (db, r) => setDoc(at(db, `partShipments/sh_${r}`), {
      id: `sh_${r}`, networkId: 'net_tavmelby', caseId: 'case_hp_0001', workOrderId: 'wo_hp_0001', partNumber: 'P-0', qty: 1,
      fromStockId: 's0', toTechnicianId: 'tech_01', status: 'requested', createdAt: '2026-11-28T08:00:00Z', updatedAt: '2026-11-28T08:00:00Z',
    }),
  },
  { name: 'read library', allowedIf: ['library.read'], run: (db) => getDoc(at(db, `docLibrary/${docEntry.id}`)) },
  {
    name: 'propose document', allowedIf: ['library.propose', 'library.verify'],
    run: (db, r) => setDoc(at(db, `docLibrary/dl_${r}`), { ...docEntry, id: `dl_${r}`, status: 'proposed', verifiedBy: null }),
  },
  { name: 'edit verified document', allowedIf: ['library.verify'], run: (db) => updateDoc(at(db, `docLibrary/${docEntry.id}`), { version: '2026-02' }) },
  {
    name: 'draft field action', allowedIf: ['fieldaction.draft', 'fieldaction.approve'],
    run: (db, r) => setDoc(at(db, `fieldActions/fd_${r}`), { ...fieldAction, id: `fd_${r}`, status: 'ai_draft', approvedBy: null }),
  },
  {
    name: 'approve field action', allowedIf: ['fieldaction.approve'],
    run: (db, r) => {
      const b = writeBatch(db);
      b.update(at(db, `fieldActions/fa_${r}`), { status: 'approved' });
      b.set(at(db, `auditEvents/fa_${r}__approved`), audit(`fa_${r}__approved`, uidOf(r), 'fieldaction.approved', { kind: 'fieldAction', id: `fa_${r}` }, [r], techOf(r)));
      return b.commit();
    },
  },
  { name: 'edit network', allowedIf: ['partner.manage'], run: (db) => updateDoc(at(db, 'networks/net_tavmelby'), { claimDeadlineHours: 48 }) },
  {
    name: 'rename company', allowedIf: ['company.manage', 'partner.manage'],
    run: (db, r) => updateDoc(at(db, `companies/${companyOf(techOf(r)) ?? 'co_tech_01'}`), { name: `Renamed by ${r}` }),
  },
  { name: 'list memberships', allowedIf: ['membership.manage', 'partner.manage'], run: (db) => getDocs(collection(db, `demos/${DEMO}/memberships`)) },
  { name: 'list audit log', allowedIf: ['audit.read'], run: (db) => getDocs(collection(db, `demos/${DEMO}/auditEvents`)) },
];

/** Permissions with no Firestore data behind them: metrics are computed, customer data stays on the device. */
const NOT_IN_FIRESTORE: Permission[] = ['metrics.read', 'customer.local'];

function stock(id: string) {
  return { id, networkId: 'net_tavmelby', location: 'warehouse', ownerId: 'wh_main', partNumber: 'P-0', name: 'Part', qty: 1, priceEur: 1, fits: [], updatedAt: '2026-11-28T08:00:00Z' };
}

const users = new Map<RoleId, Firestore>();
let owner: Firestore;

beforeAll(async () => {
  owner = client(OWNER);
  const b = writeBatch(owner);
  b.set(doc(owner, `demos/${DEMO}`), { ...net.Demo[0], id: DEMO, ownerUid: OWNER, expiresAt: inMs(3_600_000) });
  b.set(at(owner, `memberships/${OWNER}`), membership(OWNER, OWNER_ROLES, 'tech_01', null));
  for (const role of DEFAULT_ROLES) b.set(at(owner, `roles/${role.id}`), role);
  b.set(at(owner, 'networks/net_tavmelby'), net.Network[0]);
  b.set(at(owner, 'networks/net_other'), { ...net.Network[0], id: 'net_other' });
  b.set(at(owner, 'companies/co_tech_01'), net.Company[0]);
  b.set(at(owner, 'companies/co_tech_03'), { ...net.Company[0], id: 'co_tech_03', ownerTechnicianId: 'tech_03' });
  for (const t of TECHNICIANS) b.set(at(owner, `technicians/${t.id}`), t);
  b.set(at(owner, 'technicians/tech_77'), { ...TECHNICIANS[0], id: 'tech_77', networkId: 'net_other', companyId: 'co_tech_77' });
  b.set(at(owner, 'partStock/s0'), stock('s0'));
  b.set(at(owner, `docLibrary/${docEntry.id}`), docEntry);
  b.set(at(owner, `workOrders/${hp.WorkOrder[0].id}`), hp.WorkOrder[0]);
  b.set(at(owner, `visits/${hp.Visit[0].id}`), hp.Visit[0]);
  for (const r of ROLE_IDS) {
    b.set(at(owner, `joinCodes/CODE_${r}`), { roleIds: [r], technicianId: techOf(r), expiresAt: inMs(600_000), createdBy: OWNER });
    b.set(at(owner, `fieldActions/fa_${r}`), { ...fieldAction, id: `fa_${r}`, status: 'ai_draft', approvedBy: null });
  }
  await b.commit();
  await approveCase(owner, OWNER, OWNER_ROLES, 'case_hp_0001', 'tech_01');

  // The owner, as tech_01, files and submits one claim per role for the network to act on.
  for (const r of ROLE_IDS) {
    for (const id of [`cl_info_${r}`, `cl_dec_${r}`]) {
      await setDoc(at(owner, `claims/${id}`), claim(id, 'tech_01'));
      await updateDoc(at(owner, `claims/${id}`), { status: 'submitted' });
    }
  }

  for (const r of ROLE_IDS) {
    const db = client(uidOf(r));
    await setDoc(at(db, `memberships/${uidOf(r)}`), membership(uidOf(r), [r], techOf(r), `CODE_${r}`));
    users.set(r, db);
  }
  await approveCase(users.get('technician')!, uidOf('technician'), ['technician'], 'case_t03', 'tech_03');
});

afterAll(async () => {
  await Promise.all(apps.map(async (app) => { await terminate(getFirestore(app)); await deleteApp(app); }));
});

describe('role matrix in Firestore rules', () => {
  it('has a probe for every permission stored in Firestore', () => {
    const covered = new Set([...PROBES.map((p) => p.allowedIf[0]), ...NOT_IN_FIRESTORE]);
    expect(PERMISSIONS.filter((p) => !covered.has(p))).toEqual([]);
  });

  for (const r of ROLE_IDS) {
    it(`allows ${r} exactly what can() allows in the UI`, async () => {
      const expected: Record<string, boolean> = {};
      const actual: Record<string, boolean> = {};
      for (const probe of PROBES) {
        expected[probe.name] = probe.allowedIf.some((p) => can({ roleIds: [r] }, p));
        actual[probe.name] = await allowed(probe.run(users.get(r)!, r));
      }
      expect(actual).toEqual(expected);
    });
  }
});

describe('granting roles', () => {
  const grantee = 'uid-r-grantee';
  let me: Firestore;
  let admin: Firestore;
  const ref = (db: Firestore) => at(db, `memberships/${grantee}`);

  beforeAll(async () => {
    me = client(grantee);
    admin = users.get('net_admin')!;
    await setDoc(at(owner, 'joinCodes/CODE_GRANTEE'), { roleIds: ['technician'], technicianId: 'tech_03', expiresAt: inMs(600_000), createdBy: OWNER });
    await setDoc(ref(me), membership(grantee, ['technician'], 'tech_03', 'CODE_GRANTEE'));
  });

  it('refuses a technician granting themselves a permission or a role', async () => {
    const mine = membership(grantee, ['technician'], 'tech_03', 'CODE_GRANTEE');
    await denied(setDoc(ref(me), { ...mine, permissions: [...mine.permissions, 'membership.manage'] }));
    await denied(setDoc(ref(me), membership(grantee, ['technician', 'net_admin'], 'tech_03', 'CODE_GRANTEE', grantee)));
    await denied(setDoc(at(me, 'roles/technician'), { ...DEFAULT_ROLES[1], permissions: [...DEFAULT_ROLES[1].permissions, 'claim.decide'] }));
  });

  it('refuses a join that claims more than the code, another network or another company', async () => {
    const db = client('uid-r-late');
    await setDoc(at(owner, 'joinCodes/CODE_LATE01'), { roleIds: ['technician'], technicianId: 'tech_03', expiresAt: inMs(600_000), createdBy: OWNER });
    const base = membership('uid-r-late', ['technician'], 'tech_03', 'CODE_LATE01');
    const ref2 = at(db, 'memberships/uid-r-late');
    await denied(setDoc(ref2, { ...base, permissions: [...base.permissions, 'case.read_network'] }));
    await denied(setDoc(ref2, { ...base, networkId: 'net_other' }));
    await denied(setDoc(ref2, { ...base, companyId: 'co_tech_01' }));
    await denied(setDoc(ref2, { ...base, sides: ['technician', 'network'] }));
  });

  it('applies a role change in the rules as the UI shows it', async () => {
    const decide = (id: string) => {
      const b = writeBatch(me);
      b.update(at(me, `claims/${id}`), { status: 'accepted', decision });
      b.set(at(me, `auditEvents/${id}__decided`), audit(`${id}__decided`, grantee, 'claim.decided', { kind: 'claim', id }, ['technician', 'net_warranty'], 'tech_03'));
      return b.commit();
    };
    for (const id of ['cl_g1', 'cl_g2']) {
      await setDoc(at(owner, `claims/${id}`), claim(id, 'tech_01'));
      await updateDoc(at(owner, `claims/${id}`), { status: 'submitted' });
    }
    expect(can({ roleIds: ['technician'] }, 'claim.decide')).toBe(false);
    await denied(decide('cl_g1'));

    const granted = membership(grantee, ['technician', 'net_warranty'], 'tech_03', 'CODE_GRANTEE', uidOf('net_admin'));
    await denied(setDoc(ref(admin), { ...granted, grantedBy: OWNER }));
    await denied(setDoc(ref(admin), { ...granted, permissions: [...granted.permissions, 'audit.read'] }));
    await setDoc(ref(admin), granted);
    expect(can(granted, 'claim.decide')).toBe(true);
    await decide('cl_g1');

    await setDoc(ref(admin), membership(grantee, ['technician'], 'tech_03', 'CODE_GRANTEE', uidOf('net_admin')));
    await denied(decide('cl_g2'));
  });

  it('keeps network-only permissions off technician roles', async () => {
    for (const p of NETWORK_ONLY) {
      await denied(setDoc(at(owner, 'roles/technician'), { ...DEFAULT_ROLES[1], permissions: [...DEFAULT_ROLES[1].permissions, p] }));
    }
  });

  it('lets only the owner change or remove the owner membership', async () => {
    await denied(setDoc(at(admin, `memberships/${OWNER}`), membership(OWNER, ['technician'], 'tech_01', null, uidOf('net_admin'))));
    await denied(updateDoc(at(admin, `memberships/${OWNER}`), { roleIds: ['net_admin'] }));
  });
});

describe('other sandbox', () => {
  it('stays closed to every role of this one', async () => {
    const other = client('uid-r-other-owner');
    const b = writeBatch(other);
    b.set(doc(other, 'demos/demo_roles_other'), { ...net.Demo[0], id: 'demo_roles_other', ownerUid: 'uid-r-other-owner', expiresAt: inMs(3_600_000) });
    b.set(doc(other, 'demos/demo_roles_other/memberships/uid-r-other-owner'), { ...membership('uid-r-other-owner', ['net_admin'], null, null) });
    for (const role of DEFAULT_ROLES) b.set(doc(other, `demos/demo_roles_other/roles/${role.id}`), role);
    b.set(doc(other, 'demos/demo_roles_other/networks/net_tavmelby'), net.Network[0]);
    b.set(doc(other, 'demos/demo_roles_other/partStock/s0'), stock('s0'));
    await b.commit();
    for (const r of ROLE_IDS) {
      const db = users.get(r)!;
      await denied(getDoc(doc(db, 'demos/demo_roles_other/networks/net_tavmelby')));
      await denied(getDoc(doc(db, 'demos/demo_roles_other/partStock/s0')));
      await denied(getDocs(collection(db, 'demos/demo_roles_other/memberships')));
    }
  });
});
