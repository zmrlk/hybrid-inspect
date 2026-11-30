import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  cancelReply, checkReply, draftReply, manualDraft, openReply, parseReply, replyPrompt, sendReply,
  ReplyRejectedError, type ReplyDraftInput, type SendContext,
} from '../../../../src/ai/reply-draft/reply';
import { MessageSpec, parse, type Message, type SharedCase } from '../../../../src/domain';
import { InvalidModelOutputError } from '../../../../src/lib/contracts.validate';

const example = JSON.parse(readFileSync('contracts/examples/case-1-heat-pump-fix-on-site.json', 'utf8'));
const sharedCase: SharedCase = example.SharedCase[0];
const contactNames = [example.WorkOrder[0].site.contactName];
const CASE = sharedCase.id;

const techMessage: Message = {
  id: 'msg_0001', caseId: CASE, from: { role: 'technician', id: 'tech_01' },
  text: 'E-HP came back after cleaning. Should I replace the fan motor?', draftOrigin: null,
  at: '2026-11-28T09:10:00Z', kind: 'text',
};

const input = (over: Partial<ReplyDraftInput> = {}): ReplyDraftInput => ({ sharedCase, contactNames, messages: [techMessage], ...over });

const model = (text: string, inferenceSource: unknown = 'on_device') => ({
  generateContent: vi.fn(async () => ({ response: { text: () => text, inferenceSource } })),
}) as never;

const REPLY = sharedCase.decision!.steps.join('\n');

function ctx(over: Partial<SendContext> = {}): SendContext & { saved: Message[] } {
  const saved: Message[] = [];
  let n = 0;
  return {
    contactNames, caseId: CASE, from: { role: 'net_support', id: 'net_support_01' },
    newId: () => `msg_reply_${++n}`, now: () => '2026-11-28T09:15:00Z',
    save: async (m) => { saved.push(m); },
    saved, ...over,
  };
}

describe('draftReply', () => {
  it('rejects a model instruction outside the approved procedure in the draft', async () => {
    const draft = await draftReply(input(), model(JSON.stringify({ reply: 'Apply the purple training label.' })));
    expect(draft).toMatchObject({ text: '', draftOrigin: 'manual' });
  });

  it('returns an on-device draft pinned to the case, with no bytes sent', async () => {
    const m = model(JSON.stringify({ reply: REPLY }));
    const draft = await draftReply(input(), m);
    expect(draft).toMatchObject({ caseId: CASE, text: REPLY, draftOrigin: 'on_device', bytesSent: 0, failure: null });
  });

  it('takes the badge from inferenceSource and counts the bytes of a cloud draft', async () => {
    const draft = await draftReply(input(), model(JSON.stringify({ reply: REPLY }), 'in_cloud'));
    expect(draft.draftOrigin).toBe('in_cloud');
    expect(draft.bytesSent).toBe(new TextEncoder().encode(replyPrompt(input())).length);
  });

  it('falls back to an empty manual draft when the model fails, answers off-contract or hides its source', async () => {
    const failing = { generateContent: vi.fn(async () => { throw new Error('model unavailable'); }) } as never;
    for (const m of [failing, model('not json'), model(JSON.stringify({ reply: '  ' })), model(JSON.stringify({ reply: REPLY }), null)]) {
      const draft = await draftReply(input(), m);
      expect(draft).toMatchObject({ caseId: CASE, text: '', draftOrigin: 'manual' });
      expect(draft.failure).toBeTruthy();
    }
    expect(await draftReply(input(), null)).toMatchObject({ draftOrigin: 'manual', failure: 'No model available.' });
  });

  it('does not call the model when the conversation mixes in another case', async () => {
    const m = model(JSON.stringify({ reply: REPLY }));
    const draft = await draftReply(input({ messages: [{ ...techMessage, caseId: 'case_other' }] }), m);
    expect(draft.draftOrigin).toBe('manual');
    expect((m as { generateContent: ReturnType<typeof vi.fn> }).generateContent).not.toHaveBeenCalled();
  });

  it('keeps the site address and contact out of the prompt', () => {
    const withSite: SharedCase = {
      ...sharedCase,
      payload: { ...sharedCase.payload, site: { addressLine: '12 Birch Lane', postalCode: '00-950', city: 'Lindmoor', contactName: 'Site Owner', contactPhone: '+48 600 100 200', accessNotes: 'Gate code 4411' } },
    };
    const prompt = replyPrompt(input({ sharedCase: withSite }));
    for (const s of ['Birch Lane', '600 100 200', 'Gate code', 'Site Owner']) expect(prompt).not.toContain(s);
    expect(prompt).toContain('AW9-25-1182');
    expect(prompt).toContain('fan motor');
  });
});

describe('parseReply', () => {
  it('rejects a missing reply field', () => {
    expect(() => parseReply('{"text":"hi"}')).toThrow(InvalidModelOutputError);
  });
});

describe('checkReply', () => {
  it('passes a plain technical reply', () => {
    expect(checkReply(REPLY, contactNames)).toEqual([]);
  });

  it('requires a fix for a phone number, e-mail or street address', () => {
    expect(checkReply('Call me on +48 600 100 200 if it fails.', contactNames).map((i) => i.code)).toEqual(['contact_data']);
    expect(checkReply('Write to support@halvorn.example with the log.', contactNames)[0].kinds).toEqual(['email']);
    expect(checkReply('Bring the part to 12 Birch Lane tomorrow.', contactNames)[0].kinds).toEqual(['address']);
  });

  it('blocks an empty or overlong reply', () => {
    expect(checkReply('   ', contactNames).map((i) => i.code)).toEqual(['empty']);
    expect(checkReply('a'.repeat(1201), contactNames).map((i) => i.code)).toEqual(['too_long']);
  });
});

describe('sendReply', () => {
  it('sends the edited text once, to the draft case, keeping the draft origin', async () => {
    const session = openReply({ caseId: CASE, text: REPLY, draftOrigin: 'on_device', ms: 900, bytesSent: 0, failure: null });
    const c = ctx();
    const message = await sendReply(session, `${REPLY} Send me the pressure reading.`, c);
    expect(message).toMatchObject({ caseId: CASE, draftOrigin: 'on_device', kind: 'text', from: { role: 'net_support' } });
    expect(message.text).toContain('pressure reading');
    expect(() => parse(MessageSpec, message)).not.toThrow();
    expect(session).toMatchObject({ state: 'sent', messageId: message.id });

    await expect(sendReply(session, REPLY, c)).rejects.toMatchObject({ reason: 'already_sent' });
    expect(c.saved).toHaveLength(1);
  });

  it('refuses another case and contact data, and saves nothing', async () => {
    const session = openReply({ caseId: CASE, text: REPLY, draftOrigin: 'in_cloud', ms: 1, bytesSent: 10, failure: null });
    const c = ctx();
    await expect(sendReply(session, REPLY, { ...c, caseId: 'case_other' })).rejects.toMatchObject({ reason: 'wrong_case' });
    const err = await sendReply(session, 'Ring +48 600 100 200.', c).catch((e) => e);
    expect(err).toBeInstanceOf(ReplyRejectedError);
    expect(err.reason).toBe('contact_data');
    expect(c.saved).toEqual([]);
    expect(session.state).toBe('editing');
  });

  it('lets a person type the reply after a model failure; the message is manual', async () => {
    const session = openReply(manualDraft(CASE, 'model unavailable'));
    const message = await sendReply(session, 'Replace the fan capacitor from the approved kit.', ctx());
    expect(message.draftOrigin).toBe('manual');
  });

  it('sends nothing after cancel', async () => {
    const session = openReply({ caseId: CASE, text: REPLY, draftOrigin: 'on_device', ms: 1, bytesSent: 0, failure: null });
    const c = ctx();
    cancelReply(session);
    await expect(sendReply(session, REPLY, c)).rejects.toMatchObject({ reason: 'cancelled' });
    expect(c.saved).toEqual([]);
  });

  it('returns to editing when saving fails, so the reply can be sent again', async () => {
    const session = openReply({ caseId: CASE, text: REPLY, draftOrigin: 'on_device', ms: 1, bytesSent: 0, failure: null });
    await expect(sendReply(session, REPLY, ctx({ save: async () => { throw new Error('offline'); } }))).rejects.toThrow('offline');
    expect(session.state).toBe('editing');
    const c = ctx();
    await sendReply(session, REPLY, c);
    expect(c.saved).toHaveLength(1);
  });
});
