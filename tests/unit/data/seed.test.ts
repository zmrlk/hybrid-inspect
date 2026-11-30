import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { findContactData } from '../../../src/lib/privacy/payload';
import type { Visit } from '../../../src/domain';
import { createMemoryRepository } from '../../../src/data/memory/memoryRepository';
import { buildSeed, DEMO_SEED } from '../../../src/data/memory/seed';
import { PROTOTYPE_QUEUE, PROTOTYPE_REPLY, prototypeQueueEntry } from '../../../src/data/memory/seed/prototype';
import { firstTimeFixRate } from '../../../src/data/memory/seed/visits';
import { COLLECTIONS, type CollectionName, type DemoSeed } from '../../../src/data/repository';

const ids = (seed: DemoSeed, c: CollectionName) => new Set((seed[c] ?? []).map((d) => (d as { id?: string; uid?: string }).id ?? (d as { uid: string }).uid));

describe('demo seed', () => {
  const s = DEMO_SEED;
  const has = (c: CollectionName, id: string) => ids(s, c).has(id);

  it('has 5 technicians, 12 visits and 4 device families', () => {
    expect(s.technicians).toHaveLength(5);
    expect(s.visits).toHaveLength(12);
    expect(new Set(s.devices!.map((d) => d.family))).toEqual(new Set(['heat_pump', 'espresso_machine', 'industrial_pump', 'washing_machine']));
  });

  it.each([
    ['C-2288', 'espresso/duo2-service-manual.txt', 4],
    ['C-2290', 'halvorn/warranty.txt', 2],
  ] as const)('cites the warranty clause on the printed page for %s', (caseId, document, page) => {
    const warranty = s.cases!.find(record => record.id === caseId)!.decision!.warranty;
    const pages = readFileSync('public/demo/' + document, 'utf8').split(/^=== Page \d+ ===$/m);
    expect(warranty.pdfPage).toBe(page);
    expect(warranty.quote).toBeTruthy();
    expect(pages[page]).toContain(warranty.quote);
  });

  it.each([
    [new Date(2027, 11, 24, 23, 45), '2028-01-07'],
    [new Date(2028, 1, 15, 0, 15), '2028-02-29'],
  ] as const)('sets the F-gas expiry 14 calendar days after %s', (day, expectedExpiry) => {
    const seed = buildSeed(day);
    const technician = seed.technicians!.find(t => t.id === 'tech_01')!;
    expect(technician.certifications.filter(c => c.kind === 'f_gas')).toEqual([
      expect.objectContaining({ number: 'UDT-FG-4419', validUntil: expectedExpiry }),
    ]);
  });

  it('includes a zero-quantity seal kit in the profile technician’s van', () => {
    expect(s.partStock).toContainEqual(expect.objectContaining({
      location: 'van', ownerId: 'tech_01', partNumber: 'HX-SEAL-1200', qty: 0,
    }));
  });

  it('leaves the stop claim as a draft and has the missing-evidence claim waiting at the network desk', () => {
    const seed = buildSeed(new Date(2027, 0, 2));
    const claimOf = (caseId: string) => seed.claims!.find(c => c.id === seed.cases!.find(x => x.id === caseId)!.claimId)!;
    const stop = claimOf('C-2291');
    const missing = claimOf('C-2290');
    expect(stop.status).toBe('draft');
    expect(missing.status).toBe('submitted');
    expect(missing.history.map(h => h.status)).toEqual(['draft', 'submitted']);
    expect(missing.infoRequests).toEqual([]);
    const absent = Object.entries(missing.evidence).filter(([, e]) => !e.present).map(([kind]) => kind);
    expect(absent).toEqual(expect.arrayContaining(['nameplate_photo', 'commissioning_record']));
    expect(new Date(missing.reportedAt!).getTime() - new Date(missing.failureAt!).getTime()).toBe((8 * 60 + 20) * 60_000);
  });

  it('creates the four visits on the local calendar day of each new sandbox', () => {
    const day = new Date(2027, 0, 2);
    const seed = buildSeed(day);
    const visits = seed.visits!.filter(v => v.technicianId === 'tech_01');
    expect(visits.map(v => {
      const time = new Date(v.plannedStart);
      const c = seed.cases!.find(c => c.visitId === v.id)!;
      const order = seed.workOrders!.find(w => w.id === c.workOrderId)!;
      const device = seed.devices!.find(d => d.id === c.deviceId)!;
      expect(time.toDateString()).toBe(day.toDateString());
      expect(order.assignedTechnicianId).toBe(v.technicianId);
      expect(order.deviceId).toBe(device.id);
      expect(v.caseIds).toContain(c.id);
      return [time.getHours(), time.getMinutes(), c.id, device.model, c.payload.device.serialNumber, v.status, c.decision!.kind];
    })).toEqual([
      [8, 30, 'C-2284', 'AW-9', 'AW9-25-1182', 'on_site', 'fix_on_site'],
      [10, 0, 'C-2288', 'Duo 2', 'BD2-24-0457', 'planned', 'fix_on_site'],
      [10, 15, 'C-2291', 'HX-850', 'HX850-26-0186', 'on_site', 'stop'],
      [12, 0, 'C-2290', 'HX-1200 Mk II', null, 'planned', 'collect_evidence'],
    ]);
  });

  it('preserves the dispatcher handover and its underlying stop and missing evidence', () => {
    expect(new Set(Object.keys(PROTOTYPE_QUEUE))).toEqual(new Set(s.cases!.map(c => c.id)));
    expect(Object.values(PROTOTYPE_QUEUE).map(r => [r.state, r.evidence, r.slaHours])).toEqual([
      ['Unread', '5/5', 46], ['Returned', '3/5', 4], ['Taken · E. Rostova', '5/5', 41], ['Closed', '5/5', 39],
    ]);
    for (const c of s.cases!) {
      expect(c.decision).toMatchObject({ origin: 'demo_fixture', docAnswer: { origin: 'demo_fixture' } });
      expect(c.payload.imageStored).toBe(true);
    }
    const stop = s.cases!.find(c => c.id === 'C-2291')!;
    expect(stop.decision).toMatchObject({ kind: 'stop', steps: [], stopRuleIds: ['stop_dry_run'] });
    expect(s.stopRules!.find(rule => rule.id === stop.decision!.stopRuleIds[0])?.displayCode).toBe('SR-04');
    expect(s.claims!.find(cl => cl.id === stop.claimId)).toMatchObject({ status: 'draft', caseIds: [stop.id] });
    expect(s.cases!.find(c => c.id === 'C-2290')!.decision!.missingEvidence).toEqual(['nameplate_photo', 'commissioning_record']);
  });

  it('retires the prototype row on a new decision, missing claim or changed evidence', () => {
    for (const c of s.cases!) {
      const claim = s.claims!.find(cl => cl.id === c.claimId);
      expect(prototypeQueueEntry(c, claim)).toEqual(PROTOTYPE_QUEUE[c.id as keyof typeof PROTOTYPE_QUEUE]);
      expect(prototypeQueueEntry({ ...c, decision: null }, claim)).toBeUndefined();
      if (claim) {
        expect(prototypeQueueEntry(c)).toBeUndefined();
        const edited = structuredClone(claim);
        edited.evidence.purchase_proof.present = !edited.evidence.purchase_proof.present;
        expect(prototypeQueueEntry(c, edited)).toBeUndefined();
      }
    }
  });

  it('keeps the thread, activity and unsent reply distinct and stocks the technician van', () => {
    const c = s.cases!.find(c => c.id === 'C-2284')!;
    expect(c.payload.site).toMatchObject({ addressLine: '12 Example Lane', city: 'Sampleton', contactName: null, contactPhone: null, accessNotes: null });
    expect(s.messages!.filter(m => m.caseId === c.id).map(m => m.from.role)).toEqual(['tech_owner', 'net_admin']);
    expect(s.messages!.map(m => m.text)).not.toContain(PROTOTYPE_REPLY['C-2284']);
    expect(s.auditEvents!.filter(e => e.target.id === c.id).map(e => e.action)).toEqual(['payload.approved', 'decision.made', 'device.read']);
    const stock = (part: string, owner: string) => s.partStock!.find(p => p.partNumber === part && p.ownerId === owner)?.qty;
    expect([stock('AW9-HC-01', 'tech_01'), stock('AW9-HC-01', 'net_aurel'), stock('BRV-GSK-58', 'tech_01')]).toEqual([1, 8, 2]);
  });

  it('shares only the site address and contains no phone number in a shared case', () => {
    for (const record of s.cases!) {
      expect(record.payload.site?.contactPhone ?? null).toBeNull();
      const findings = findContactData({ ...record.payload.card, symptom: JSON.stringify(record) });
      expect(findings.filter(f => f.kind === 'phone'), record.id).toEqual([]);
    }
  });

  it('reads the approved JPEG and privacy counts for every walkthrough case', async () => {
    const repo = createMemoryRepository('approved-fixture-images', structuredClone(s));
    try {
      const hashes = new Set<string>();
      for (const record of s.cases!) {
        const image = await repo.getCaseImage(record.id);
        expect(image, record.id).toBeTruthy();
        const { jpeg, width, height, sha256 } = image!;
        expect(Array.from(jpeg.slice(0, 3))).toEqual([0xff, 0xd8, 0xff]);
        expect(Math.max(width, height)).toBeLessThanOrEqual(1280);
        expect(jpeg.length).toBeLessThanOrEqual(700 * 1024);
        expect(createHash('sha256').update(jpeg).digest('hex')).toBe(sha256);
        const masks = record.id === 'C-2284' ? 2 : 0;
        expect(record.payload).toMatchObject({ imageSha256: sha256, maskCount: masks, imageStored: true });
        expect(record.privacyStats).toMatchObject({ bytesSent: jpeg.length, masksApplied: masks,
          findingsByKind: masks ? { face: 1, phone_number: 1 } : {} });
        hashes.add(sha256);
      }
      expect(hashes.size).toBe(4);
    } finally {
      repo.close();
    }
  });

  it('keeps fixture images out of cases with a different approval', async () => {
    const cases = structuredClone(s.cases!);
    cases[0].payload.imageSha256 = cases[1].payload.imageSha256;
    cases[1].payload.imageStored = false;
    const repo = createMemoryRepository('different-approval', { cases });
    try {
      expect(await repo.getCaseImage(cases[0].id)).toBeNull();
      expect(await repo.getCaseImage(cases[1].id)).toBeNull();
    } finally {
      repo.close();
    }
  });

  it('every document is valid and every id is unique within its collection', () => {
    const repo = createMemoryRepository('seed-valid', s);
    repo.close();
    for (const [collection, docs] of Object.entries(s)) {
      expect(Object.hasOwn(COLLECTIONS, collection)).toBe(true);
      expect(Array.isArray(docs)).toBe(true);
      expect(ids(s, collection as CollectionName).size, collection).toBe(docs.length);
    }
  });

  it('every reference leads to an existing record', () => {
    const packs = s.devicePacks!;
    for (const n of s.networks!) n.packIds.forEach((p) => expect(has('devicePacks', p), p).toBe(true));
    for (const p of packs) p.docIds.forEach((d) => expect(has('docLibrary', d), d).toBe(true));
    for (const a of [...s.fieldActions!, ...s.stopRules!]) expect(has('devicePacks', a.packId), a.id).toBe(true);
    for (const c of s.companies!) expect(has('technicians', c.ownerTechnicianId), c.id).toBe(true);
    for (const t of s.technicians!) expect(has('companies', t.companyId), t.id).toBe(true);
    for (const d of s.devices!) {
      expect(has('devicePacks', d.packId), d.id).toBe(true);
      d.serviceHistory.forEach((h) => h.visitId && expect(has('visits', h.visitId), h.visitId).toBe(true));
    }
    for (const w of s.workOrders!) {
      expect(has('devices', w.deviceId), w.id).toBe(true);
      if (w.assignedTechnicianId) expect(has('technicians', w.assignedTechnicianId), w.id).toBe(true);
      if (w.claimId) expect(has('claims', w.claimId), w.id).toBe(true);
      const visits = s.visits!.filter((v) => v.workOrderId === w.id);
      expect(visits.map((v) => v.id).sort(), w.id).toEqual([...w.visitIds].sort());
      expect(visits.map((v) => v.sequence).sort(), w.id).toEqual(visits.map((_, i) => i + 1));
    }
    const partNumbers = new Set(s.partStock!.map((p) => p.partNumber));
    for (const v of s.visits!) {
      expect(has('workOrders', v.workOrderId), v.id).toBe(true);
      expect(has('technicians', v.technicianId), v.id).toBe(true);
      v.caseIds.forEach((c) => expect(has('cases', c), c).toBe(true));
      v.partsUsed.forEach((p) => expect(partNumbers.has(p.partNumber), p.partNumber).toBe(true));
    }
    for (const c of s.cases!) {
      for (const k of ['visits', 'workOrders', 'devices', 'technicians'] as const) {
        const ref = { visits: c.visitId, workOrders: c.workOrderId, devices: c.deviceId, technicians: c.technicianId }[k];
        expect(ref !== null && has(k, ref), `${c.id} ${k}`).toBe(true);
      }
      c.decision?.partsAvailability.forEach((p) => expect(partNumbers.has(p.partNumber), p.partNumber).toBe(true));
    }
    for (const cl of s.claims!) {
      expect(has('workOrders', cl.workOrderId) && has('devices', cl.deviceId) && has('technicians', cl.technicianId), cl.id).toBe(true);
      cl.caseIds.forEach((c) => expect(has('cases', c), c).toBe(true));
    }
    for (const sh of s.partShipments!) {
      expect(has('partStock', sh.fromStockId), sh.fromStockId).toBe(true);
      expect(has('cases', sh.caseId) && has('workOrders', sh.workOrderId) && has('technicians', sh.toTechnicianId), sh.id).toBe(true);
    }
    for (const p of s.partStock!) {
      const owner = p.location === 'van' ? has('technicians', p.ownerId) : has('networks', p.ownerId);
      expect(owner, p.id).toBe(true);
    }
    for (const m of s.messages!) expect(has('cases', m.caseId), m.id).toBe(true);
    for (const m of s.memberships!) if (m.technicianId) expect(has('technicians', m.technicianId), m.uid).toBe(true);
  });

  it('covers the edge cases: second visit, expired certificate, empty stock, empty history', () => {
    const second = s.visits!.find((v) => v.sequence === 2)!;
    expect(s.workOrders!.find((w) => w.id === second.workOrderId)!.status).toBe('second_visit_needed');
    const expired = s.technicians!.flatMap((t) => t.certifications).filter((c) => c.validUntil && c.validUntil < '2026-11-28');
    expect(expired.length).toBeGreaterThan(0);
    expect(s.partStock!.some((p) => p.location === 'warehouse' && p.qty === 0)).toBe(true);
    const vanWithoutStock = s.technicians!.filter((t) => t.vanStockId && !s.partStock!.some((p) => p.ownerId === t.id));
    expect(vanWithoutStock.map((t) => t.id)).toContain('tech_03');
    expect(s.devices!.some((d) => d.serviceHistory.length === 0)).toBe(true);
  });

  it('a reset rebuilds the same counts and ids even after the previous sandbox was changed', async () => {
    const repo = createMemoryRepository('seed-reset-a', buildSeed());
    const before = await repo.list('visits');
    await repo.remove('visits', before[0].id);
    const tech = (await repo.get('technicians', 'tech_01'))!;
    await repo.put('technicians', { ...tech, displayName: 'Changed' });
    repo.close();
    const again = buildSeed();
    expect(again).toEqual(buildSeed());
    expect(again).toEqual(DEMO_SEED);
    expect(again.visits!.map((v) => v.id)).toEqual(before.map((v) => v.id));
    again.visits!.length = 0;
    expect(buildSeed().visits).toHaveLength(12);
  });

  it.each([
    ['C-2284', 'fa_aw9_clean_hx', 'FA-104'],
    ['C-2288', 'fa_bd2_group_gasket', 'FA-208'],
  ])('resolves the display code for %s through its decision', (caseId, actionId, code) => {
    const decision = s.cases!.find(c => c.id === caseId)?.decision;
    expect(decision?.fieldActionId).toBe(actionId);
    expect(s.fieldActions!.find(action => action.id === decision?.fieldActionId)?.displayCode).toBe(code);
  });

  it('first-time fix rate never divides by zero', () => {
    expect(firstTimeFixRate([])).toBeNull();
    expect(firstTimeFixRate(s.visits!.filter((v) => v.status === 'planned'))).toBeNull();
    const rate = firstTimeFixRate(s.visits!)!;
    expect(rate).toBeGreaterThanOrEqual(0);
    expect(rate).toBeLessThanOrEqual(1);
    expect(Number.isFinite(rate)).toBe(true);
  });

  it('holds no customer data from the local file', () => {
    const text = JSON.stringify(s);
    for (const key of ['customerId', 'email', 'rawNote', 'rawPhoto', 'rawPhotoKey', 'masks', 'localReview']) {
      expect(text, key).not.toContain(`"${key}"`);
    }
    for (const w of s.workOrders!) {
      expect(w.site?.contactPhone ?? '+00 000 000 000', w.id).toMatch(/^(?:555-0142|\+00 000 000 \d{3})$/);
      expect(w.site?.contactName ?? 'Site contact', w.id).not.toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
    }
  });
});

const completed = (id: string, sequence: number, outcome: Visit['outcome']): Visit => ({
  id, workOrderId: 'wo_x', technicianId: 'tech_01', sequence, status: 'completed', plannedStart: '2026-11-28T08:00:00Z',
  arrivedAt: null, completedAt: null, outcome, partsUsed: [], caseIds: [],
});

describe('firstTimeFixRate', () => {
  it('counts only first visits', () => {
    expect(firstTimeFixRate([completed('a', 1, 'fixed'), completed('b', 1, 'parts_needed'), completed('c', 2, 'fixed')])).toBe(0.5);
  });
});
