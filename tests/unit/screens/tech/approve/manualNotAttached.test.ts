import { describe, expect, it } from 'vitest';
import case1 from '../../../../../contracts/examples/case-1-heat-pump-fix-on-site.json';
import type { DevicePack, DocLibraryEntry, ServiceDecision } from '../../../../../src/domain';
import { MANUAL_NOT_ATTACHED, withUnattachedManuals } from '../../../../../src/screens/tech/approve/decision';

const decision = case1.SharedCase[0].decision as ServiceDecision;
const entry = case1.DocLibraryEntry[0] as DocLibraryEntry;
const pack = { ...(case1.DevicePack[0] as DevicePack), docIds: [entry.id] };

describe('withUnattachedManuals', () => {
  it('names a manual that did not load at the start of the summary', () => {
    const out = withUnattachedManuals(decision, { pack, documents: [{ entry, pdf: null, pages: null }] });
    expect(out.summary).toBe(`${MANUAL_NOT_ATTACHED}: ${entry.title}. ${decision.summary}`);
    expect(out).toMatchObject({ kind: decision.kind, steps: decision.steps });
  });

  it('preserves the exact instruction under STOP when a manual is unavailable', () => {
    const stopped = { ...decision, kind: 'escalate' as const, stopRuleIds: ['rule'], summary: 'Isolate the device.' };
    expect(withUnattachedManuals(stopped, { pack, documents: [] }).summary).toBe(stopped.summary);
  });

  it('leaves the decision as it is when every manual was attached', () => {
    const pdf = new Blob(['%PDF-1.4'], { type: 'application/pdf' });
    expect(withUnattachedManuals(decision, { pack, documents: [{ entry, pdf, pages: ['page 1'] }] })).toBe(decision);
  });

  it('names a pack document that is not in the library by its id', () => {
    const out = withUnattachedManuals(decision, { pack: { ...pack, docIds: [entry.id, 'doc_missing'] }, documents: [] });
    expect(out.summary).toBe(`${MANUAL_NOT_ATTACHED}: ${entry.id}, doc_missing. ${decision.summary}`);
  });
});
