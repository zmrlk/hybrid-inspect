import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DECISION_KINDS, DEFAULT_ROLES, DomainReferenceError, RECORD_SPECS, RoleSpec, checkDecision, parse, permissionsFor,
  type FieldAction, type RecordName, type ServiceDecision, type SharedCase, type StopRule,
} from '../../../src/domain';

const DIR = 'contracts/examples';
const files = readdirSync(DIR).filter((f) => f.endsWith('.json'));
const examples = Object.fromEntries(files.map((f) => [f, JSON.parse(readFileSync(`${DIR}/${f}`, 'utf8')) as Record<string, unknown[]>]));

describe('contracts/examples', () => {
  it.each(files)('%s: every record matches its spec', (file) => {
    for (const [name, records] of Object.entries(examples[file])) {
      expect(Object.keys(RECORD_SPECS)).toContain(name);
      records.forEach((r, i) => parse(RECORD_SPECS[name as RecordName], r, `${file}:${name}[${i}]`));
    }
  });

  it.each(files)('%s: decisions reference approved actions and known stop rules', (file) => {
    const ex = examples[file];
    const actions = (ex.FieldAction ?? []) as FieldAction[];
    const rules = (ex.StopRule ?? []) as StopRule[];
    const decisions = [
      ...((ex.SharedCase ?? []) as SharedCase[]).map((c) => c.decision).filter((d): d is ServiceDecision => d !== null),
      ...((ex.ServiceDecision ?? []) as ServiceDecision[]),
    ];
    decisions.forEach((d) => checkDecision(d, actions, rules));
  });

  it('cover every decision kind', () => {
    const kinds = new Set<string>();
    for (const ex of Object.values(examples)) {
      ((ex.SharedCase ?? []) as SharedCase[]).forEach((c) => c.decision && kinds.add(c.decision.kind));
      ((ex.ServiceDecision ?? []) as ServiceDecision[]).forEach((d) => kinds.add(d.kind));
    }
    expect([...kinds].sort()).toEqual([...DECISION_KINDS].sort());
  });

  it('store memberships with permissions expanded from their roles', () => {
    for (const m of examples['network.json'].Membership as { roleIds: never[]; permissions: string[] }[]) {
      expect([...m.permissions].sort()).toEqual(permissionsFor(m.roleIds).sort());
    }
  });
});

describe('checkDecision', () => {
  const ex = examples['case-1-heat-pump-fix-on-site.json'];
  const decision = (ex.SharedCase as SharedCase[])[0].decision!;
  const actions = ex.FieldAction as FieldAction[];

  it('accepts legacy actions without a display code and validates it when present', () => {
    const { displayCode, ...legacy } = actions[0];
    expect(parse(RECORD_SPECS.FieldAction, legacy)).toEqual(legacy);
    expect(displayCode).toBe('FA-104');
    expect(() => checkDecision({ ...decision, fieldActionId: 'FA-104' }, actions, [])).toThrow(DomainReferenceError);
    const longest = 'A'.repeat(16);
    expect(parse(RECORD_SPECS.FieldAction, { ...legacy, displayCode: longest }).displayCode).toBe(longest);
    for (const invalid of [longest + 'A', 104, null]) {
      expect(() => parse(RECORD_SPECS.FieldAction, { ...legacy, displayCode: invalid })).toThrow('displayCode');
    }
  });

  it('rejects an unknown fieldActionId', () => {
    expect(() => checkDecision({ ...decision, fieldActionId: 'fa_missing' }, actions, [])).toThrow(DomainReferenceError);
  });

  it('rejects an action that is not approved', () => {
    expect(() => checkDecision(decision, [{ ...actions[0], status: 'ai_draft' }], [])).toThrow('not approved');
  });

  it('rejects steps without an approved action or a cited document', () => {
    const bare = { ...decision, kind: 'escalate' as const, fieldActionId: null, docAnswer: { ...decision.docAnswer, citations: [] } };
    expect(() => checkDecision(bare, actions, [])).toThrow('cited document');
  });
});

describe('DEFAULT_ROLES', () => {
  it('match the role spec and cover every role once', () => {
    DEFAULT_ROLES.forEach((r) => parse(RoleSpec, r));
    expect(new Set(DEFAULT_ROLES.map((r) => r.id)).size).toBe(DEFAULT_ROLES.length);
  });
});
