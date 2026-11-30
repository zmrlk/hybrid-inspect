import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { SharedCase } from '../../../../src/domain';
import {
  QUEUE_SUMMARY_MAX, fitQueueRow, triageCase, triageFacts, triagePrompt, type TriageModels,
} from '../../../../src/ai/queue-triage/triage';

const example = (file: string) =>
  (JSON.parse(readFileSync(`contracts/examples/${file}`, 'utf8')) as { SharedCase: SharedCase[] }).SharedCase[0];
const stopCase = example('case-3-industrial-pump-stop.json');
const fixCase = example('case-2-espresso-fix-on-site.json');

type Source = 'on_device' | 'in_cloud';
const answer = (body: object | string, inferenceSource: Source) => ({
  generateContent: async () => ({
    response: { inferenceSource, text: () => (typeof body === 'string' ? body : JSON.stringify(body)) },
  }),
}) as never;
const failing = (msg: string) => ({ generateContent: async () => { throw new Error(msg); } }) as never;

function models(over: Partial<{ preferred: unknown; cloud: unknown; status: string }>): TriageModels & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    preferred: async () => { calls.push('preferred'); return over.preferred as never; },
    cloud: async () => { calls.push('cloud'); return over.cloud as never; },
    localStatus: async () => (over.status ?? 'available') as never,
  };
}

const ok = { urgency: 'normal', reason: 'Fixed on site with an approved action.', summary: 'Espresso machine: pump fault, fixed on site' };

describe('triageCase', () => {
  it('marks a STOP case urgent from the stop rule even when the model says normal', async () => {
    const t = await triageCase(stopCase, models({ preferred: answer(ok, 'on_device') }));
    expect(t).toMatchObject({ state: 'triaged', urgency: 'urgent', urgencyFrom: 'stop_rule', origin: 'on_device', bytesSent: 0 });
    expect(t.reason).toContain('stop_dry_run');
  });

  it('fits the summary into one queue row', async () => {
    const long = { ...ok, summary: `Halvorn HX-850 pump\nwith a scorched impeller ${'and more detail '.repeat(10)}` };
    const t = await triageCase(stopCase, models({ preferred: answer(long, 'on_device') }));
    expect(t.summary!.length).toBeLessThanOrEqual(QUEUE_SUMMARY_MAX);
    expect(t.summary).not.toContain('\n');
    expect(t.summary!.endsWith('…')).toBe(true);
  });

  it('takes urgency from the model when no stop rule fired', async () => {
    const t = await triageCase(fixCase, models({ preferred: answer(ok, 'on_device') }));
    expect(t).toMatchObject({ urgency: 'normal', urgencyFrom: 'model', summary: ok.summary });
  });

  it('records a cloud answer to the preferred call as in_cloud with its request size', async () => {
    const t = await triageCase(fixCase, models({ preferred: answer(ok, 'in_cloud'), status: 'unavailable' }));
    expect(t).toMatchObject({ origin: 'in_cloud', localModel: 'unavailable' });
    expect(t.bytesSent).toBeGreaterThan(0);
  });

  it('retries in the cloud when the preferred call fails and keeps the reason', async () => {
    const m = models({ preferred: failing('nano crashed'), cloud: answer(ok, 'in_cloud') });
    const t = await triageCase(fixCase, m);
    expect(m.calls).toEqual(['preferred', 'cloud']);
    expect(t).toMatchObject({ state: 'triaged', origin: 'in_cloud' });
    expect(t.error).toContain('nano crashed');
  });

  it('treats a hung preferred call as a failure and retries in the cloud', async () => {
    const hung = { generateContent: () => new Promise(() => {}) } as never;
    const t = await triageCase(fixCase, models({ preferred: hung, cloud: answer(ok, 'in_cloud') }), 20);
    expect(t).toMatchObject({ state: 'triaged', origin: 'in_cloud' });
    expect(t.error).toContain('20 ms');
  });

  it('rejects invalid JSON from the preferred model and falls back', async () => {
    const t = await triageCase(fixCase, models({ preferred: answer('{"urgency":"maybe"}', 'on_device'), cloud: answer(ok, 'in_cloud') }));
    expect(t.origin).toBe('in_cloud');
  });

  it('rejects an on-device answer from the cloud-only retry', async () => {
    const t = await triageCase(fixCase, models({ preferred: failing('x'), cloud: answer(ok, 'on_device') }));
    expect(t.state).toBe('failed');
  });

  it('leaves the case in the queue when both models fail, STOP still urgent', async () => {
    const t = await triageCase(stopCase, models({ preferred: failing('local down'), cloud: failing('cloud down') }));
    expect(t).toMatchObject({ state: 'failed', summary: null, origin: null, urgency: 'urgent', urgencyFrom: 'stop_rule' });
    expect(t.error).toContain('local down');
    expect(t.error).toContain('cloud down');
  });

  it('takes urgency from the stop rules at once when the device has no local model', async () => {
    const offline = models({ status: 'unavailable' });
    expect(await triageCase(fixCase, offline)).toMatchObject({ state: 'manual', urgency: 'normal', urgencyFrom: 'rules', origin: 'manual' });
    expect(await triageCase(stopCase, offline)).toMatchObject({ state: 'manual', urgency: 'urgent', urgencyFrom: 'stop_rule', origin: 'manual' });
    expect(offline.calls).toEqual([]);
  });

  it('reports an empty card without calling a model', async () => {
    const empty: SharedCase = {
      ...fixCase,
      decision: null,
      payload: { ...fixCase.payload, card: { equipment: null, serialNumber: null, symptom: ' ', workDone: null, nextStep: null, severity: null } },
    };
    const m = models({ status: 'unavailable' });
    const t = await triageCase(empty, m);
    expect(t).toMatchObject({ state: 'empty', urgency: null, summary: null, localModel: 'unavailable' });
    expect(m.calls).toEqual([]);
  });
});

describe('triage prompt', () => {
  it('reads only approved case fields, never site contact', () => {
    const withSite: SharedCase = {
      ...stopCase,
      payload: {
        ...stopCase.payload,
        site: { addressLine: '1 Example Street', postalCode: '00-000', city: 'Sampletown', contactName: 'Alex Example', contactPhone: '+00 000 000 000', accessNotes: 'Gate code 1234' },
      },
    };
    const prompt = triagePrompt(withSite);
    for (const leaked of ['Example Street', 'Alex Example', '+00 000', 'Gate code', withSite.technicianId]) {
      expect(prompt).not.toContain(leaked);
    }
    expect(Object.keys(triageFacts(withSite))).not.toContain('site');
  });
});

describe('fitQueueRow', () => {
  it('keeps short text and collapses whitespace', () => {
    expect(fitQueueRow('  a\n b  ')).toBe('a b');
  });
});
