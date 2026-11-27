import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { DomainValidationError, type AuditEvent, type CaseImage, type Message, type SharedCase } from '../../../src/domain';
import type { Repository } from '../../../src/data/repository';

/** Two tabs of the same sandbox, both seeded with case `case_hp_0001` of technician `tech_01`. */
export interface Tabs {
  technician: Repository;
  network: Repository;
}

export const CASE_ID = 'case_hp_0001';

export const message = (id: string, caseId = CASE_ID): Message => ({
  id, caseId, from: { role: 'tech_owner', id: 'tech_01' }, text: 'Compressor replaced, please confirm the claim.',
  draftOrigin: null, at: '2026-11-28T11:00:00Z', kind: 'text',
});

const heatPumpCase = (JSON.parse(readFileSync('contracts/examples/case-1-heat-pump-fix-on-site.json', 'utf8')) as {
  SharedCase: SharedCase[];
}).SharedCase[0];

/** A second approval of the heat pump visit under `id`, with its audit entry and masked image. */
export function approval(id: string) {
  const sharedCase: SharedCase = { ...heatPumpCase, id };
  const audit = {
    id: `${id}__approved`, networkId: 'net_aurel', action: 'payload.approved',
    actor: { uid: 'uid-repo-owner', roleIds: ['net_admin', 'tech_owner'], technicianId: 'tech_01' },
    target: { kind: 'case', id }, at: '2026-11-28T10:00:00Z', summary: 'Technician approved the shared case.',
    before: null, after: 'approved',
  } as AuditEvent;
  const image: CaseImage = {
    jpeg: new Uint8Array([0xff, 0xd8, 9, 8, 7, 0xff, 0xd9]), width: 1280, height: 960, sha256: heatPumpCase.payload.imageSha256,
  };
  return { sharedCase, audit, image };
}

const settle = () => new Promise((r) => setTimeout(r, 300));

/** The read, write and subscription contract of {@link Repository}, run against every adapter. */
export function repositoryScenario(open: () => Promise<Tabs>): void {
  it('reads a document, a missing key and a list', async () => {
    const { technician } = await open();
    expect((await technician.get('cases', CASE_ID))?.technicianId).toBe('tech_01');
    expect(await technician.get('cases', 'case_missing')).toBeNull();
    expect((await technician.list('technicians')).map((t) => t.id)).toContain('tech_01');
  });

  it('a change written in one tab reaches a document subscription in the other', async () => {
    const { technician, network } = await open();
    const seen: (string | null)[] = [];
    const stop = technician.subscribeDoc('cases', CASE_ID, (c) => seen.push(c ? c.claimId ?? 'none' : null));
    await vi.waitFor(() => expect(seen).toEqual(['none']));
    const c = (await network.get('cases', CASE_ID))!;
    await network.put('cases', { ...c, claimId: 'claim_hp_0001' });
    await vi.waitFor(() => expect(seen.at(-1)).toBe('claim_hp_0001'));
    stop();
  });

  it('a query subscription starts empty and receives the message written in the other tab', async () => {
    const { technician, network } = await open();
    const counts: number[] = [];
    const stop = network.subscribe('messages', { caseId: CASE_ID }, (m) => counts.push(m.length));
    await vi.waitFor(() => expect(counts).toEqual([0]));
    await technician.put('messages', message('msg_1'));
    await vi.waitFor(() => expect(counts.at(-1)).toBe(1));
    stop();
  });

  it('retrying the same write does not duplicate it', async () => {
    const { technician } = await open();
    await technician.put('messages', message('msg_retry'));
    await technician.put('messages', message('msg_retry'));
    expect(await technician.list('messages', { caseId: CASE_ID })).toHaveLength(1);
  });

  it('an unsubscribed listener is not called again, and unsubscribing twice is harmless', async () => {
    const { technician, network } = await open();
    const onChange = vi.fn();
    const stop = network.subscribe('messages', { caseId: CASE_ID }, onChange);
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    stop();
    stop();
    await technician.put('messages', message('msg_after'));
    await settle();
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('refuses a document outside the contract before it is written', async () => {
    const { technician } = await open();
    const c = (await technician.get('cases', CASE_ID))!;
    await expect(technician.put('cases', { ...c, rawNote: 'customer phone 555' } as never))
      .rejects.toBeInstanceOf(DomainValidationError);
    expect(await technician.get('cases', CASE_ID)).not.toHaveProperty('rawNote');
  });

  it('an approved case and its masked image read back the same in the other tab; a retry writes nothing', async () => {
    const { technician, network } = await open();
    const a = approval('case_hp_0009');
    expect(await technician.approveCase(a)).toBe(true);
    await vi.waitFor(async () => expect(await network.get('cases', 'case_hp_0009')).not.toBeNull());
    const image = await network.getCaseImage('case_hp_0009');
    expect(image?.jpeg).toBeInstanceOf(Uint8Array);
    expect([...image!.jpeg]).toEqual([...a.image.jpeg]);
    expect(image).toMatchObject({ width: 1280, height: 960, sha256: a.image.sha256 });
    expect(Object.keys((await network.get('cases', 'case_hp_0009'))!).sort()).toEqual(Object.keys(a.sharedCase).sort());
    expect(await network.get('auditEvents', 'case_hp_0009__approved')).not.toBeNull();
    expect(await technician.approveCase(a)).toBe(false);
    expect(await network.getCaseImage('case_missing')).toBeNull();
  });

  it('refuses an image that is not the approved one and writes nothing', async () => {
    const { technician } = await open();
    const a = approval('case_hp_0010');
    await expect(technician.approveCase({ ...a, image: { ...a.image, sha256: 'f'.repeat(64) } })).rejects.toThrow('image does not match');
    await expect(technician.approveCase({ ...a, audit: { ...a.audit, id: 'case_other__approved' } })).rejects.toThrow('audit entry');
    expect(await technician.get('cases', 'case_hp_0010')).toBeNull();
  });
}
