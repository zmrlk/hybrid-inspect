import { readFileSync } from 'node:fs';
import { it, expect, vi } from 'vitest';
import { draftReply, openReply, sendReply, checkReply } from '../../src/ai/reply-draft/reply';
import * as privacy from '../../src/lib/privacy/payload';

const sample = JSON.parse(readFileSync('contracts/examples/case-1-heat-pump-fix-on-site.json', 'utf8')).SharedCase[0];

it('a support draft for a stopped case cannot publish model-written procedural text outside the catalogue', async () => {
  const wrong = 'Replace the simulator training label with the purple spare.';
  const stopped = {
    ...sample,
    decision: {
      ...sample.decision,
      kind: 'stop',
      fieldActionId: null,
      summary: 'Stop work.',
      steps: [],
      missingEvidence: [],
    },
  };
  const fake = {
    generateContent: async () => ({
      response: { text: () => JSON.stringify({ reply: wrong }), inferenceSource: 'on_device' },
    }),
  };
  const draft = await draftReply({ sharedCase: stopped, messages: [], contactNames: [] }, fake as never);
  const saved: string[] = [];
  await sendReply(openReply(draft), draft.text, {
    contactNames: [],
    caseId: sample.id,
    from: { id: 'net_support_01', role: 'net_support' },
    newId: () => 'msg_check',
    now: () => new Date().toISOString(),
    save: async (msg) => {
      saved.push(msg.text);
    },
  }).catch(() => undefined);
  expect(saved).not.toContain(wrong);
});

it('keeps historical messages containing the order contact out of model requests', async () => {
  const model = { generateContent: vi.fn() };
  const message = {
    id: 'message',
    caseId: sample.id,
    from: { role: 'technician' as const, id: 'tech' },
    at: sample.createdAt,
    kind: 'text' as const,
    draftOrigin: null,
    text: 'Update for Example Training Contact.',
  };
  const draft = await draftReply(
    { sharedCase: sample, messages: [message], contactNames: ['Example Training Contact'] },
    model,
  );
  expect(model.generateContent).not.toHaveBeenCalled();
  expect(draft).toMatchObject({ draftOrigin: 'manual', bytesSent: 0, text: '' });
});

it('recognizes a synthetic customer label consistently in the service card and in the message validator', () => {
  const trainingLabel = 'Example Training Contact';
  const harmless = 'Service update for ' + trainingLabel;
  const form = {
    equipment: null,
    serialNumber: null,
    symptom: harmless,
    workDone: null,
    nextStep: null,
    severity: null,
  };
  const cardMatches = privacy.findContactData(form, [trainingLabel]).length;
  const messageMatches = checkReply(harmless, [trainingLabel]).length;
  expect(cardMatches).toBeGreaterThan(0);
  expect(messageMatches).toBeGreaterThan(0);
});
