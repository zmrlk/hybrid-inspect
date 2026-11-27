import { expect, it, vi } from 'vitest';
import { DomainValidationError, type Message } from '../../../src/domain';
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
}
