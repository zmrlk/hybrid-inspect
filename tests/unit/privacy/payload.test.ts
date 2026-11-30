import { describe, expect, it, vi } from 'vitest';
import type { ServiceCard } from '../../../src/lib/contracts';

// jsdom has no createImageBitmap; the masking itself is covered by the redaction e2e test.
vi.mock('../../../src/lib/redaction/mask', () => ({
  applyMasks: vi.fn(async (image: Blob) => new Blob([await image.arrayBuffer(), new Uint8Array([1])], { type: 'image/jpeg' })),
}));

const { assertStillApproved, buildApprovedPayload, findContactData, maskForCloud, PayloadRejectedError } =
  await import('../../../src/lib/privacy/payload');

const card: ServiceCard = {
  equipment: 'HX-450 pump', serialNumber: 'HX450-26-0417', symptom: 'Mechanical seal leaks after 10 minutes at 6 bar',
  workDone: 'Checked seal faces', nextStep: 'Replace seal kit HX-SEAL-450', severity: 'MEDIUM',
};
const raw = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe1])], { type: 'image/jpeg' });
const now = new Date('2026-11-27T12:00:00Z');

async function rejected(op: Promise<unknown>, reason: string) {
  await expect(op).rejects.toBeInstanceOf(PayloadRejectedError);
  await expect(op).rejects.toMatchObject({ reason });
}

describe('buildApprovedPayload', () => {
  it('builds a frozen payload with hash, version and time', async () => {
    const image = await maskForCloud(raw, [{ x: 0, y: 0, width: 1, height: 1 }]);
    const p = await buildApprovedPayload(card, image, now);
    expect(p).toMatchObject({ card, image, approvedAt: '2026-11-27T12:00:00.000Z' });
    expect(p.imageSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(p.version).toMatch(/^[0-9a-f]{16}$/);
    expect(Object.isFrozen(p) && Object.isFrozen(p.card)).toBe(true);
  });

  it('gives a different version when the card or image differs', async () => {
    const image = await maskForCloud(raw, []);
    const a = await buildApprovedPayload(card, image, now);
    const b = await buildApprovedPayload({ ...card, symptom: 'Bearing noise' }, image, now);
    const c = await buildApprovedPayload(card, await maskForCloud(new Blob([new Uint8Array([9])], { type: 'image/jpeg' }), []), now);
    expect(new Set([a.version, b.version, c.version]).size).toBe(3);
  });

  it('blocks the raw photo', async () => {
    await rejected(buildApprovedPayload(card, raw, now), 'unmasked_image');
  });

  it('blocks a copy of the masked bytes that did not come from maskForCloud', async () => {
    const image = await maskForCloud(raw, []);
    await rejected(buildApprovedPayload(card, new Blob([await image.arrayBuffer()], { type: 'image/jpeg' }), now), 'unmasked_image');
  });

  it('blocks a field outside the allow-list', async () => {
    await rejected(buildApprovedPayload({ ...card, customerName: 'Synthetic Person' }, await maskForCloud(raw, []), now), 'unknown_field');
  });

  it('blocks a field with the wrong type', async () => {
    await rejected(buildApprovedPayload({ ...card, severity: 'URGENT' }, await maskForCloud(raw, []), now), 'invalid_card');
  });

  it('checks known local names even after manual confirmation and allows a technical card', async () => {
    const image = await maskForCloud(raw, [{ x: 0, y: 0, width: 1, height: 1 }]);
    const names = ['Łucja Zorza'];
    const build = (symptom: string) => buildApprovedPayload({ ...card, symptom }, image, now, 'technician_confirmed', names);
    await expect(build('Contact łucja zorza.')).rejects.toMatchObject({ reason: 'contact_data', findings: [{ field: 'symptom', kind: 'name' }] });
    await expect(build('Pressure 6 bar')).resolves.toMatchObject({ card: { symptom: 'Pressure 6 bar' } });
  });

  it.each([
    ['symptom', 'phone', 'Customer asks for a call on +48 512 345 678'],
    ['workDone', 'phone', 'Call the owner at 555-0142 before the visit'],
    ['nextStep', 'phone', 'Ring 555.0142 on arrival'],
    ['workDone', 'email', 'Sent report to tech.contact@example.test'],
    ['nextStep', 'address', 'Return to 42 Harbour Road next week'],
    ['symptom', 'name', 'Leak at group head 2. Mira Kestrel from the cafe asked to be called back.'],
    ['nextStep', 'address', 'Deliver to ul. Przyk\u0142adowa 5'],
    ['symptom', 'address', 'Site at 00-950 Warszawa'],
  ])('blocks a %s with a %s', async (field, kind, text) => {
    const op = buildApprovedPayload({ ...card, [field]: text }, await maskForCloud(raw, []), now);
    await rejected(op, 'contact_data');
    await expect(op).rejects.toMatchObject({ findings: [{ field, kind }] });
  });
});

describe('findContactData', () => {
  it('does not flag serial numbers, part numbers or measurements', () => {
    expect(findContactData({ ...card, symptom: 'Pressure 10-120 bar, 1450 rpm, 2026-11-27, part HX-SEAL-1200' })).toEqual([]);
    expect(findContactData({ ...card, symptom: 'AW9-25-1182, BD2-24-0457, HX850-26-0186, BRV-GSK-58, AW9-HC-01 at 08:30, dT 11.2 K to 5.1 K, 780 rpm' })).toEqual([]);
  });
});

describe('assertStillApproved', () => {
  it('passes when nothing changed', async () => {
    const image = await maskForCloud(raw, []);
    const p = await buildApprovedPayload(card, image, now);
    await expect(assertStillApproved(p, { ...card }, image)).resolves.toBeUndefined();
  });

  it('voids the approval when the card changes', async () => {
    const image = await maskForCloud(raw, []);
    const p = await buildApprovedPayload(card, image, now);
    await rejected(assertStillApproved(p, { ...card, workDone: 'Replaced seal' }, image), 'changed_after_approval');
  });

  it('voids the approval when the masks change', async () => {
    const image = await maskForCloud(raw, []);
    const p = await buildApprovedPayload(card, image, now);
    const remasked = await maskForCloud(new Blob([new Uint8Array([7])], { type: 'image/jpeg' }), [{ x: 1, y: 1, width: 2, height: 2 }]);
    await rejected(assertStillApproved(p, card, remasked), 'changed_after_approval');
  });

  it('cannot be bypassed by editing the approved card in place', async () => {
    const p = await buildApprovedPayload(card, await maskForCloud(raw, []), now);
    expect(() => { (p.card as { symptom: string | null }).symptom = 'changed'; }).toThrow(TypeError);
  });
});

describe('messages shown in the demo video', () => {
  it('uses the exact re-approval subtitle', async () => {
    const image = await maskForCloud(raw, []);
    const p = await buildApprovedPayload(card, image, now);
    await expect(assertStillApproved(p, { ...card, symptom: 'x' }, image)).rejects.toThrow(/^Changed after approval\. Approve again before sending\.$/);
  });
});
