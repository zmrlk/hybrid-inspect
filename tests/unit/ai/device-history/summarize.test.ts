import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { InvalidModelOutputError } from '../../../../src/lib/contracts.validate';
import {
  deviceChronology, parseSummary, summarizeDeviceHistory, summarySchema,
  type DeviceHistorySource, type HistoryViewer,
} from '../../../../src/ai/device-history/summarize';
import type { Device, SharedCase, Visit, WorkOrder } from '../../../../src/domain';

const example = JSON.parse(readFileSync('contracts/examples/case-1-heat-pump-fix-on-site.json', 'utf8')) as {
  Device: Device[]; WorkOrder: WorkOrder[]; Visit: Visit[]; SharedCase: SharedCase[];
};
const device = example.Device[0];
const order = example.WorkOrder[0];
const firstVisit: Visit = {
  ...example.Visit[0], id: 'visit_hp_0001a', sequence: 1, outcome: 'parts_needed', caseIds: ['case_hp_0001a'],
  arrivedAt: '2026-11-28T08:12:00Z', completedAt: '2026-11-28T09:05:00Z',
};
const secondVisit: Visit = {
  ...example.Visit[0], id: 'visit_hp_0001b', sequence: 2, outcome: 'fixed', caseIds: ['case_hp_0001b'],
  partsUsed: [{ partNumber: 'AUR-FAN-9', qty: 1, from: 'warehouse' }],
  plannedStart: '2026-11-30T08:00:00Z', arrivedAt: '2026-11-30T08:05:00Z', completedAt: '2026-11-30T09:00:00Z',
};
const caseOf = (visit: Visit, decidedAt: string, summary: string): SharedCase => ({
  ...example.SharedCase[0], id: visit.caseIds[0], visitId: visit.id,
  decision: { ...example.SharedCase[0].decision!, summary, decidedAt },
});
const twoArrivals: DeviceHistorySource = {
  device,
  workOrders: [{ ...order, visitIds: [firstVisit.id, secondVisit.id] }],
  // Given out of order on purpose: the chronology must not depend on input order.
  visits: [secondVisit, firstVisit],
  cases: [
    caseOf(secondVisit, '2026-11-30T08:40:00Z', 'Fan motor replaced'),
    caseOf(firstVisit, '2026-11-28T08:42:00Z', 'Fan motor needs a new part'),
  ],
};
const network: HistoryViewer = { networkId: 'net_tavmelby', permissions: ['case.read_network'], technicianId: null };

function fakeModel(answer: object, inferenceSource: string) {
  const generateContent = vi.fn(async () => ({ response: { inferenceSource, text: () => JSON.stringify(answer) } }));
  return { generateContent } as unknown as Parameters<typeof summarizeDeviceHistory>[1] & { generateContent: typeof generateContent };
}

describe('deviceChronology', () => {
  it('orders two arrivals for one work order, each visit before its own decision', () => {
    const events = deviceChronology(twoArrivals, network);
    expect(events.map((e) => [e.ref, e.kind, e.visitId])).toEqual([
      ['#1', 'commissioning', null],
      ['#2', 'visit', 'visit_hp_0001a'],
      ['#3', 'decision', 'visit_hp_0001a'],
      ['#4', 'visit', 'visit_hp_0001b'],
      ['#5', 'decision', 'visit_hp_0001b'],
    ]);
    expect(events[1].text).toContain('Visit 1');
    expect(events[3].text).toContain('Visit 2');
    expect(events[3].text).toContain('1x AUR-FAN-9');
  });

  it('puts the visit before its decision when both share one instant', () => {
    const sameInstant = { ...twoArrivals, cases: [caseOf(firstVisit, firstVisit.arrivedAt!, 'Same minute')], visits: [firstVisit] };
    expect(deviceChronology(sameInstant, network).map((e) => e.kind)).toEqual(['commissioning', 'visit', 'decision']);
  });

  it('gives nothing for empty data', () => {
    expect(deviceChronology({ device: null, workOrders: [], visits: [], cases: [] }, network)).toEqual([]);
  });

  it('gives nothing to a viewer of another network, even for the same device id and serial number', () => {
    expect(deviceChronology(twoArrivals, { ...network, networkId: 'net_other' })).toEqual([]);
  });

  it('drops records of another network that reuse the device id and serial number', () => {
    const foreignOrder: WorkOrder = { ...order, id: 'wo_other', networkId: 'net_other', visitIds: ['visit_other'] };
    const foreignVisit: Visit = { ...secondVisit, id: 'visit_other', workOrderId: 'wo_other', caseIds: ['case_other'] };
    const foreign: DeviceHistorySource = {
      device,
      workOrders: [foreignOrder],
      visits: [foreignVisit],
      cases: [{ ...caseOf(foreignVisit, '2026-11-30T08:40:00Z', 'Foreign'), workOrderId: 'wo_other' }],
    };
    expect(deviceChronology(foreign, network).map((e) => e.kind)).toEqual(['commissioning']);
  });

  it('shows a technician only their own visits and cases', () => {
    const own = { ...secondVisit, technicianId: 'tech_04' };
    const source = { ...twoArrivals, visits: [firstVisit, own], cases: [...twoArrivals.cases] };
    const tech: HistoryViewer = { networkId: 'net_tavmelby', permissions: ['case.read_own'], technicianId: 'tech_04' };
    expect(deviceChronology(source, tech).map((e) => [e.kind, e.visitId])).toEqual([
      ['commissioning', null], ['visit', 'visit_hp_0001b'], ['decision', 'visit_hp_0001b'],
    ]);
  });

  it('gives nothing to a role without case access', () => {
    expect(deviceChronology(twoArrivals, { ...network, permissions: ['parts.read'] })).toEqual([]);
  });

  it('leaves out planned and cancelled visits', () => {
    const planned = { ...secondVisit, status: 'planned' as const, completedAt: null, arrivedAt: null };
    const events = deviceChronology({ ...twoArrivals, visits: [firstVisit, planned] }, network);
    expect(events.some((e) => e.visitId === secondVisit.id)).toBe(false);
  });
});

describe('parseSummary', () => {
  const events = deviceChronology(twoArrivals, network);

  it('orders lines by their earliest event and attaches dates and links', () => {
    const raw = JSON.stringify({ lines: [
      { text: 'Second visit replaced the fan motor.', refs: ['#5', '#4'] },
      { text: 'First visit found the fan motor needs a part.', refs: ['#3', '#2'] },
    ] });
    const { lines } = parseSummary(raw, events);
    expect(lines.map((l) => l.text)).toEqual(['First visit found the fan motor needs a part.', 'Second visit replaced the fan motor.']);
    expect(lines[0].events.map((e) => [e.at, e.visitId, e.caseId])).toEqual([
      ['2026-11-28T08:12:00Z', 'visit_hp_0001a', null],
      ['2026-11-28T08:42:00Z', 'visit_hp_0001a', 'case_hp_0001a'],
    ]);
  });

  it.each([
    ['#2: Visit 1 needed a part (#3).', 'Visit 1 needed a part.'],
    ['Commissioned AW-9 (refs:', 'Commissioned AW-9'],
    ['Fan replaced. (refs: ["#3", "#4"])', 'Fan replaced.'],
    ['Error E5 cleared (#4)', 'Error E5 cleared'],
  ])('removes event ids echoed into %j', (text, expected) => {
    const raw = JSON.stringify({ lines: [{ text, refs: ['#2', '#4'] }] });
    expect(parseSummary(raw, events).lines[0].text).toBe(expected);
  });

  it.each([
    ['not JSON', 'nope'],
    ['no lines', JSON.stringify({ lines: [] })],
    ['an unknown ref', JSON.stringify({ lines: [{ text: 'x', refs: ['#2', '#4', '#9'] }] })],
    ['an empty line', JSON.stringify({ lines: [{ text: ' ', refs: ['#2', '#4'] }] })],
    ['a line with only an event id', JSON.stringify({ lines: [{ text: '(refs: #2)', refs: ['#2', '#4'] }] })],
    ['a visit left out', JSON.stringify({ lines: [{ text: 'Only the first visit.', refs: ['#2', '#3'] }] })],
  ])('rejects %s', (_, raw) => {
    expect(() => parseSummary(raw, events)).toThrow(InvalidModelOutputError);
  });

  it('limits refs in the schema to the events sent', () => {
    const schema = summarySchema(events) as { properties: { lines: { items: { properties: { refs: { items: { enum: string[] } } } } } } };
    expect(schema.properties.lines.items.properties.refs.items.enum).toEqual(['#1', '#2', '#3', '#4', '#5']);
  });
});

describe('summarizeDeviceHistory', () => {
  const events = deviceChronology(twoArrivals, network);
  const answer = { lines: [{ text: 'Two visits fixed the fan.', refs: ['#2', '#4'] }] };

  it('calls no model when there are no events', async () => {
    const model = fakeModel(answer, 'on_device');
    expect(await summarizeDeviceHistory([], model)).toBeNull();
    expect(model.generateContent).not.toHaveBeenCalled();
  });

  it('takes the badge from inferenceSource and sends no bytes on device', async () => {
    const run = await summarizeDeviceHistory(events, fakeModel(answer, 'on_device'));
    expect(run?.origin).toBe('on_device');
    expect(run?.bytesSent).toBeUndefined();
  });

  it('counts the request bytes when the answer came from the cloud', async () => {
    const run = await summarizeDeviceHistory(events, fakeModel(answer, 'in_cloud'));
    expect(run?.origin).toBe('in_cloud');
    expect(run?.bytesSent).toBeGreaterThan(0);
  });

  it('asks once more when the first answer leaves out a visit', async () => {
    const model = fakeModel(answer, 'in_cloud');
    const partial = { lines: [{ text: 'Only the first visit.', refs: ['#2'] }] };
    model.generateContent.mockResolvedValueOnce({ response: { inferenceSource: 'in_cloud', text: () => JSON.stringify(partial) } });
    const run = await summarizeDeviceHistory(events, model);
    expect(model.generateContent).toHaveBeenCalledTimes(2);
    expect(run?.data.lines).toHaveLength(1);
    const once = (await summarizeDeviceHistory(events, fakeModel(answer, 'in_cloud')))!.bytesSent!;
    expect(run?.bytesSent).toBe(2 * once);
  });

  it('gives up after the second rejected answer', async () => {
    const model = fakeModel({ lines: [{ text: 'Only the first visit.', refs: ['#2'] }] }, 'on_device');
    await expect(summarizeDeviceHistory(events, model)).rejects.toThrow(InvalidModelOutputError);
    expect(model.generateContent).toHaveBeenCalledTimes(2);
  });

  it('rejects an answer without a known inference source', async () => {
    await expect(summarizeDeviceHistory(events, fakeModel(answer, 'unknown'))).rejects.toThrow(InvalidModelOutputError);
  });
});
