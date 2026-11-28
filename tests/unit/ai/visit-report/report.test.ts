import { describe, expect, it, vi } from 'vitest';
import {
  CustomerDataInTechnicalPartError, approveTechnicalPartForCloud, assertNoCustomerData, buildVisitReport,
  reportContact, technicalPart, type TechnicalPart,
} from '../../../../src/ai/visit-report/report';
import type { Customer } from '../../../../src/domain/local';

const customer: Customer = {
  id: 'cust-1', name: 'Mira Testowa', phone: '+48 600 111 222', email: 'mira@example.test',
  address: '12 Fictional Lane, 00-001 Sampleton', notes: null, deviceIds: ['dev-1'], history: [],
};
const contact = reportContact(customer, null);

const technical = (): TechnicalPart => technicalPart({
  visit: { outcome: 'fixed', partsUsed: [{ partNumber: 'HX-PUMP-01', qty: 1, from: 'van' }] },
  device: { model: 'Halvorn HX-450', serialNumber: 'HX450-0001' },
  card: { equipment: null, serialNumber: null, symptom: 'Pump noise', workDone: 'Replaced circulation pump', nextStep: null, severity: 'MEDIUM' },
  decision: null,
  partNames: { 'HX-PUMP-01': 'Circulation pump' },
});

const answer = (summary: string, inferenceSource: string) => ({
  generateContent: vi.fn(async (_request: unknown) => ({ response: { text: () => JSON.stringify({ summary }), inferenceSource } })),
});
const failing = () => ({ generateContent: vi.fn(async () => { throw new Error('no on-device model'); }) });

const markers = [customer.name, customer.phone!, customer.email!, customer.address!, '600111222'];
const sentText = (model: { generateContent: { mock: { calls: unknown[][] } } }) =>
  JSON.stringify(model.generateContent.mock.calls.map((c) => c[0]));

describe('technicalPart', () => {
  it('carries the outcome and parts by name, and no customer fields', () => {
    const t = technical();
    expect(t).toMatchObject({ outcome: 'fixed', deviceModel: 'Halvorn HX-450', parts: [{ partNumber: 'HX-PUMP-01', name: 'Circulation pump', qty: 1 }] });
    expect(() => assertNoCustomerData(t, contact)).not.toThrow();
  });

  it('flags a customer name or phone typed into free text', () => {
    expect(() => assertNoCustomerData({ ...technical(), workDone: 'Told Mira Testowa to bleed radiators' }, contact)).toThrow(CustomerDataInTechnicalPartError);
    expect(() => assertNoCustomerData({ ...technical(), nextStep: 'Call 600-111-222' }, contact)).toThrow(CustomerDataInTechnicalPartError);
  });
});

describe('buildVisitReport', () => {
  it('uses the on-device summary and joins the contact only locally', async () => {
    const local = answer('Your Halvorn HX-450 was repaired; one circulation pump was replaced.', 'on_device');
    const cloud = answer('cloud', 'in_cloud');
    const report = await buildVisitReport(
      { visitId: 'v-1', date: '2026-11-27', technical: technical(), contact },
      { onDevice: () => local as never, cloud: async () => cloud as never },
    );
    expect(report).toMatchObject({ origin: 'on_device', bytesSent: 0, fallbackReason: null, contact: { name: 'Mira Testowa' } });
    expect(report.summary).toContain('circulation pump');
    expect(cloud.generateContent).not.toHaveBeenCalled();
    for (const m of markers) expect(sentText(local)).not.toContain(m);
  });

  it('without a local model and without approval sends nothing and falls back to the template', async () => {
    const cloud = answer('cloud', 'in_cloud');
    const report = await buildVisitReport(
      { visitId: 'v-1', date: null, technical: technical(), contact },
      { onDevice: failing as never, cloud: async () => cloud as never },
    );
    expect(cloud.generateContent).not.toHaveBeenCalled();
    expect(report.origin).toBe('manual');
    expect(report.summary).toContain('1 × Circulation pump');
    expect(report.summary).toContain('repaired');
    expect(report.fallbackReason).toContain('no on-device model');
  });

  it('with approval sends only the technical part to the cloud', async () => {
    const approved = approveTechnicalPartForCloud(technical(), contact);
    const cloud = answer('Your device was repaired.', 'in_cloud');
    const report = await buildVisitReport(
      { visitId: 'v-1', date: null, technical: approved, contact },
      { onDevice: failing as never, cloud: async () => cloud as never },
    );
    expect(report).toMatchObject({ origin: 'in_cloud', summary: 'Your device was repaired.' });
    expect(report.bytesSent).toBe(new TextEncoder().encode(sentText(cloud).slice(1, -1)).length);
    expect(sentText(cloud)).toContain('Circulation pump');
    for (const m of markers) expect(sentText(cloud)).not.toContain(m);
  });

  it('an edited technical part loses the approval', async () => {
    const approved = approveTechnicalPartForCloud(technical(), contact);
    const cloud = answer('x', 'in_cloud');
    const report = await buildVisitReport(
      { visitId: 'v-1', date: null, technical: { ...approved, nextStep: 'Check again in a week' }, contact },
      { onDevice: failing as never, cloud: async () => cloud as never },
    );
    expect(cloud.generateContent).not.toHaveBeenCalled();
    expect(report.origin).toBe('manual');
  });

  it('refuses to approve a technical part with customer data', () => {
    expect(() => approveTechnicalPartForCloud({ ...technical(), workDone: 'mira@example.test asked for a call' }, contact))
      .toThrow(CustomerDataInTechnicalPartError);
  });

  it('rejects a cloud-labelled answer from the local path and an invalid summary', async () => {
    const report = await buildVisitReport(
      { visitId: 'v-1', date: null, technical: technical(), contact },
      { onDevice: () => answer('from cloud', 'in_cloud') as never },
    );
    expect(report.origin).toBe('manual');
    const empty = await buildVisitReport(
      { visitId: 'v-1', date: null, technical: technical(), contact },
      { onDevice: () => answer('', 'on_device') as never },
    );
    expect(empty.origin).toBe('manual');
    expect(empty.fallbackReason).toContain('InvalidModelOutputError');
  });
});
