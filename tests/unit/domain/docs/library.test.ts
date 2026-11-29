import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DOC_KINDS, DocLibraryEntrySpec, DomainReferenceError, parse, permissionsFor,
  type Device, type DevicePack, type DocLibraryEntry, type FieldAction,
} from '../../../../src/domain';
import { checkActionSource, docTarget, docsForModel, retireDoc, sourceRejection, verifyDoc } from '../../../../src/domain/docs/library';

const load = (f: string) => JSON.parse(readFileSync(`contracts/examples/${f}`, 'utf8')) as Record<string, unknown[]>;
const heatPump = load('case-1-heat-pump-fix-on-site.json');
const network = load('network.json');

const manual = heatPump.DocLibraryEntry[0] as DocLibraryEntry;
const action = heatPump.FieldAction[0] as FieldAction;
const target = docTarget(heatPump.Device[0] as Device, heatPump.DevicePack[0] as DevicePack);
const proposal = network.DocLibraryEntry[0] as DocLibraryEntry;
const knowledge = permissionsFor(['net_knowledge']);

const kindDoc = (kind: (typeof DOC_KINDS)[number]): DocLibraryEntry => ({ ...manual, id: `doc_aw9_${kind}`, kind, url: `${manual.url}#${kind}` });
const library = [...DOC_KINDS.map(kindDoc), proposal];

describe('doc library', () => {
  it('returns every verified document kind for the matching model, ignoring case and spacing', () => {
    expect(docsForModel(library, target).map((d) => d.kind)).toEqual([...DOC_KINDS]);
    expect(docsForModel(library, { ...target, manufacturer: 'TAVMELBY' })).toEqual([]);
    expect(docsForModel(library, { ...target, model: ' aw-9 ' })).toHaveLength(DOC_KINDS.length);
    expect(docsForModel(library, target, ['warranty_terms', 'error_codes']).map((d) => d.id)).toEqual(['doc_aw9_warranty_terms', 'doc_aw9_error_codes']);
  });

  it('returns nothing for another model, manufacturer or network', () => {
    expect(docsForModel(library, { ...target, model: 'AW-12' })).toEqual([]);
    expect(docsForModel(library, { ...target, manufacturer: 'Halvorn Industrial Pumps' })).toEqual([]);
    expect(docsForModel(library, { ...target, networkId: 'net_other' })).toEqual([]);
  });

  it('accepts a verified library document of the right model as an action source', () => {
    expect(() => checkActionSource(action, [manual], target)).not.toThrow();
  });

  it.each([
    ['retired document', { ...manual, status: 'retired' as const }, 'is retired'],
    ['proposal outside the library', { ...manual, source: 'web_search' as const, status: 'proposed' as const, verifiedBy: null }, 'not the network library'],
    ['proposed library document', { ...manual, status: 'proposed' as const, verifiedBy: null }, 'is proposed'],
    ['foreign model', { ...manual, models: ['AW-12'] }, 'does not cover Tavmelby AW-9'],
  ])('rejects a %s as an action source', (_, entry, reason) => {
    expect(() => checkActionSource(action, [entry], target)).toThrow(DomainReferenceError);
    expect(() => checkActionSource(action, [entry], target)).toThrow(reason);
  });

  it('rejects an action whose citation is missing, unknown or points at another URL', () => {
    expect(() => checkActionSource({ ...action, source: { ...action.source, docId: null } }, [manual], target)).toThrow('cites no library document');
    expect(() => checkActionSource(action, [], target)).toThrow('unknown doc');
    expect(() => checkActionSource({ ...action, source: { ...action.source, url: 'https://example.com/x.pdf' } }, [manual], target)).toThrow('cites https://example.com/x.pdf');
  });

  it('verifies a proposal into the library, keeping proposer, model, version, language and URL', () => {
    const verified = verifyDoc(proposal, 'net_eng_01', knowledge, '2026-11-28T12:00:00Z');
    parse(DocLibraryEntrySpec, verified, 'verified');
    expect(verified).toMatchObject({ status: 'verified', source: 'library', verifiedBy: { id: 'net_eng_01', at: '2026-11-28T12:00:00Z' } });
    for (const k of ['proposedBy', 'models', 'version', 'language', 'url', 'manufacturer'] as const) expect(verified[k]).toEqual(proposal[k]);
    const hx = { networkId: 'net_aurel', manufacturer: 'Halvorn Industrial Pumps', model: 'HX-1200' };
    expect(sourceRejection(proposal, hx)).toMatch('web_search');
    expect(sourceRejection(verified, hx)).toBeNull();
  });

  it('retires a document, which then drops out of the library and keeps its authors', () => {
    const retired = retireDoc(manual, knowledge);
    expect(retired).toMatchObject({ status: 'retired', proposedBy: manual.proposedBy, verifiedBy: manual.verifiedBy });
    expect(docsForModel([retired], target)).toEqual([]);
  });

  it('lets only library.verify holders change status, and only along proposed -> verified -> retired', () => {
    const tech = permissionsFor(['technician']);
    expect(() => verifyDoc(proposal, 'tech_03', tech, '2026-11-28T12:00:00Z')).toThrow('needs library.verify');
    expect(() => retireDoc(manual, tech)).toThrow('needs library.verify');
    expect(() => verifyDoc(manual, 'net_eng_01', knowledge, '2026-11-28T12:00:00Z')).toThrow('only proposed');
    expect(() => retireDoc(retireDoc(manual, knowledge), knowledge)).toThrow('already retired');
  });
});
