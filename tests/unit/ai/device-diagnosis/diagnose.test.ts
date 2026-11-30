import { readFileSync } from 'node:fs';
import type { FunctionCall, GenerativeModel } from 'firebase/ai';
import { describe, expect, it, vi } from 'vitest';
import example from '../../../../contracts/examples/case-1-heat-pump-fix-on-site.json';
import bundle from '../../../../public/demo/heat-pump/pack.json';
import profileData from '../../../../public/demo/devices/rb-hp-1.profile.json';
import { approveDiagnosticCard, buildDiagnosticCard, diagnose } from '../../../../src/ai/device-diagnosis/diagnose';
import { parseDeviceProfile } from '../../../../src/domain/device-profile';
import type { DevicePack, DocLibraryEntry, FieldAction, Technician } from '../../../../src/domain';
import { importExportText } from '../../../../src/device/import';
import { sanitizeExport } from '../../../../src/device/sanitize/sanitize';

const source = readFileSync('public/demo/devices/rb-hp-1-before.txt', 'utf8');
const pack = bundle.DevicePack[0] as DevicePack;
const action = bundle.FieldAction[0] as FieldAction;
const profile = parseDeviceProfile(profileData);
const rule = bundle.StopRule[0];
const pages = Array.from({ length: 32 }, () => '');
pages[13] = action.source.quote;
pages[14] = rule.source.quote;
const maintenanceClause = 'Cleaning is routine maintenance.';
pages[2] = `Warranty terms\n${maintenanceClause}`;
const context = {
  pack, actions: [action], technician: example.Technician[0] as Technician, stock: [], now: '2026-11-27T20:00:00Z',
  documents: [{ entry: bundle.DocLibraryEntry[0] as DocLibraryEntry, pages, pdf: new Blob(['fixture'], { type: 'application/pdf' }) }],
};

async function clean(text = source) {
  const imported = importExportText(text, { kind: 'file', name: 'private-file' });
  if (!imported.ok) throw new Error(imported.message);
  return sanitizeExport(imported.value, async () => { throw new Error('Offline'); });
}

function cloud(options: { tool?: string; source?: string; line?: number; quote?: string } = {}) {
  const requests: unknown[] = [];
  const generateContent = vi.fn(async (request: unknown) => {
    requests.push(structuredClone(request));
    const calls: FunctionCall[] = requests.length === 1 ? [{ name: options.tool ?? 'readApprovedDiagnosticCard', args: {}, id: 'call1' }] : [];
    return { response: {
      inferenceSource: options.source ?? 'in_cloud', functionCalls: () => calls,
      candidates: [{ content: { role: 'model', parts: calls.map(functionCall => ({ type: 'functionCall', functionCall })) } }],
      text: () => JSON.stringify({
        kind: 'fix_on_site', fieldActionId: action.id, summary: 'Use the catalogue action.', evidenceLine: options.line ?? 10,
        citations: [{ ...action.source, quote: options.quote ?? action.source.quote }],
        warranty: { status: 'NOT_COVERED', reason: 'Maintenance.', docId: action.source.docId, pdfPage: 3, quote: maintenanceClause },
        missingEvidence: [],
      }),
    } };
  });
  return { requests, factory: vi.fn(async () => ({ generateContent }) as unknown as GenerativeModel) };
}

describe('approved controller diagnosis', () => {
  it('preserves the approved case STOP when later telemetry has a routine fault', async () => {
    const card = buildDiagnosticCard(await clean(), profile, pack);
    approveDiagnosticCard(card);
    const model = cloud();
    const result = await diagnose(card, { ...context, localStopIds: ['stop_aw9_safety_bypass'] }, model.factory);
    expect(result).toMatchObject({ nextStep: 'stop', steps: [], stopRuleIds: ['stop_aw9_safety_bypass'] });
    expect(model.factory).not.toHaveBeenCalled();
  });

  it('keeps site data off the card and requires approval of the exact immutable preview', async () => {
    const sanitized = await clean();
    const card = buildDiagnosticCard(sanitized, profile, pack);
    const model = cloud();
    await expect(diagnose(card, context, model.factory)).rejects.toThrow('Approve');
    expect(model.factory).not.toHaveBeenCalled();
    expect(() => approveDiagnosticCard({ ...card })).toThrow();
    expect(Object.isFrozen(card.readings[0])).toBe(true);
    approveDiagnosticCard(card);
    sanitized.readings.find(r => r.key === 'fault.active')!.value = 'changed';
    const result = await diagnose(card, context, model.factory);
    expect(result).toMatchObject({
      kind: 'action', fieldActionId: action.id, steps: action.steps, reading: { key: 'fault.active', value: 'E-HP', line: 10 },
      citation: action.source, warranty: { status: 'NOT_COVERED', pdfPage: 3 }, origin: 'in_cloud',
    });
    const sent = JSON.stringify(model.requests);
    expect(sent).toContain('counter.dry_run_minutes');
    expect(sent).toContain('functionResponse');
    expect(sent).not.toMatch(/river-corn|HALDEN-HOME|Mira Halden|private-file|config\.|note\.|fault\.history/);
    expect(result.bytesSent).toBeGreaterThan(0);
    await expect(diagnose({ ...card }, context, model.factory)).rejects.toThrow('Approve');
  });

  it('overrides a repair proposal with the stop rule, its reading, its passage and no steps', async () => {
    const card = buildDiagnosticCard(await clean(source.replace('fault.active=E-HP', 'fault.active=E-LP')), profile, pack);
    approveDiagnosticCard(card);
    const result = await diagnose(card, context, cloud({ line: 12 }).factory);
    expect(result).toMatchObject({
      kind: 'stop', nextStep: 'escalate', steps: [], safetyFirst: [], fieldActionId: null, summary: rule.message,
      stopRuleIds: [rule.id], reading: { key: 'fault.active', line: 10, value: 'E-LP' },
      citation: { pdfPage: rule.source.pdfPage, quote: rule.source.quote },
    });
  });

  it('never dispatches a write or accepts an unconfirmed inference source', async () => {
    const card = buildDiagnosticCard(await clean(), profile, pack);
    approveDiagnosticCard(card);
    for (const options of [{ tool: 'writeSetting' }, { source: 'on_device' }]) {
      const model = cloud(options);
      await expect(diagnose(card, context, model.factory)).rejects.toThrow();
      expect(model.requests).toHaveLength(1);
    }
  });

  it('rejects missing evidence and an unverified document; a fabricated citation leaves the warranty for review', async () => {
    const card = buildDiagnosticCard(await clean(), profile, pack);
    approveDiagnosticCard(card);
    await expect(diagnose(card, context, cloud({ line: 29 }).factory)).rejects.toThrow('approved reading');
    const fabricated = await diagnose(card, context, cloud({ quote: 'Fabricated' }).factory);
    expect(fabricated).toMatchObject({ kind: 'review', steps: [], citation: null, warranty: { status: 'NEEDS_REVIEW', pdfPage: null } });
    const model = cloud();
    await expect(diagnose(card, { ...context, documents: [] }, model.factory)).rejects.toThrow('verified pack PDF');
    expect(model.factory).not.toHaveBeenCalled();
  });

  it('refuses an approved action cited for a different fault', async () => {
    const card = buildDiagnosticCard(await clean(source.replace('fault.active=E-HP', 'fault.active=E-FN')), profile, pack);
    approveDiagnosticCard(card);
    await expect(diagnose(card, context, cloud().factory)).rejects.toThrow('different active fault');
  });

  it('rejects malformed technical values and mismatched profile identity before sharing', async () => {
    const bad = await clean(source.replace('read.fault.active=E-HP', 'read.fault.active=installer@example.test'));
    expect(() => buildDiagnosticCard(bad, profile, pack)).toThrow('Invalid diagnostic reading');
    const cleanExport = await clean();
    expect(() => buildDiagnosticCard(cleanExport, { ...profile, status: 'ai_draft' }, pack)).toThrow('profile');
  });

  it('accepts a legacy pack with its own approved action, documents and authorization', async () => {
    const legacyPack: DevicePack = { ...pack, manufacturer: 'Aurel' };
    const legacyDocs = context.documents.map(d => ({ ...d, entry: { ...d.entry, manufacturer: 'Aurel' } }));
    const card = buildDiagnosticCard(await clean(), profile, legacyPack);
    expect(card).toMatchObject({ packId: 'pack_aurel_aw', manufacturer: profile.identify.manufacturer, model: 'AW-9' });
    approveDiagnosticCard(card);
    const legacyAction = { ...action, filterBy: { ...action.filterBy, manufacturer: legacyPack.manufacturer } };
    const technician = { ...context.technician, authorizations: context.technician.authorizations.map(
      auth => ({ ...auth, manufacturer: legacyPack.manufacturer }),
    ) };
    const result = await diagnose(card, { ...context, pack: legacyPack, documents: legacyDocs, actions: [legacyAction], technician }, cloud().factory);
    expect(result).toMatchObject({ kind: 'action', fieldActionId: action.id });
  });

  it('still refuses a pack with another id or without the controller model', async () => {
    const sanitized = await clean();
    expect(() => buildDiagnosticCard(sanitized, profile, { ...pack, id: 'pack_other' })).toThrow('does not match');
    expect(() => buildDiagnosticCard(sanitized, profile, { ...pack, models: ['AW-12'] })).toThrow('does not match');
    const foreign = await clean(source.replace(/^identify\.manufacturer=.*$/m, 'identify.manufacturer=Other Heat'));
    expect(() => buildDiagnosticCard(foreign, profile, pack)).toThrow('does not match');
  });
});
