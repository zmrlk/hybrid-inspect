import { describe, expect, it } from 'vitest';
import type { Visit } from '../../../src/domain';
import { createMemoryRepository } from '../../../src/data/memory/memoryRepository';
import { buildSeed, DEMO_SEED } from '../../../src/data/memory/seed';
import { firstTimeFixRate } from '../../../src/data/memory/seed/visits';
import type { CollectionName, DemoSeed } from '../../../src/data/repository';

const ids = (seed: DemoSeed, c: CollectionName) => new Set((seed[c] ?? []).map((d) => (d as { id?: string; uid?: string }).id ?? (d as { uid: string }).uid));

describe('demo seed', () => {
  const s = DEMO_SEED;
  const has = (c: CollectionName, id: string) => ids(s, c).has(id);

  it('has 5 technicians, 12 visits and 3 device families', () => {
    expect(s.technicians).toHaveLength(5);
    expect(s.visits).toHaveLength(12);
    expect(new Set(s.devices!.map((d) => d.family))).toEqual(new Set(['heat_pump', 'espresso_machine', 'industrial_pump']));
  });

  it('every document is valid and every id is unique within its collection', () => {
    const repo = createMemoryRepository('seed-valid', s);
    repo.close();
    for (const [c, docs] of Object.entries(s) as [CollectionName, unknown[]][]) expect(ids(s, c).size, c).toBe(docs.length);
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
        expect(has(k, ref), `${c.id} ${k}`).toBe(true);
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

  it('first-time fix rate never divides by zero', () => {
    expect(firstTimeFixRate([])).toBeNull();
    expect(firstTimeFixRate(s.visits!.filter((v) => v.status === 'planned'))).toBeNull();
    const rate = firstTimeFixRate(s.visits!)!;
    expect(rate).toBeGreaterThan(0);
    expect(rate).toBeLessThanOrEqual(1);
    expect(Number.isFinite(rate)).toBe(true);
  });

  it('holds no customer data from the local file', () => {
    const text = JSON.stringify(s);
    for (const key of ['customerId', 'email', 'rawNote', 'rawPhoto', 'rawPhotoKey', 'masks', 'localReview']) {
      expect(text, key).not.toContain(`"${key}"`);
    }
    for (const w of s.workOrders!) {
      expect(w.site?.contactPhone ?? '+00 000 000 000', w.id).toMatch(/^\+00 000 000 \d{3}$/);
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
