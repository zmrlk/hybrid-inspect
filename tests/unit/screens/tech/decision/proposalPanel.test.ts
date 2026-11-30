// @ts-expect-error The client entry exposes the public Svelte API without a declaration file.
import * as client from '../../../../../node_modules/svelte/src/index-client.js';
import { expect, it } from 'vitest';
import type { DocLibraryEntry, FieldAction, ServiceDecision, StopRule } from '../../../../../src/domain';
import Panel from '../../../../../src/screens/tech/decision/proposal/ProposalPanel.svelte';
import example from '../../../../../contracts/examples/case-1-heat-pump-fix-on-site.json';
import stopped from '../../../../../contracts/examples/case-3-industrial-pump-stop.json';

const repair = example.SharedCase[0].decision as ServiceDecision;
const action = example.FieldAction[0] as FieldAction;
const manual = example.DocLibraryEntry.find(d => d.id === repair.docAnswer.citations[0].docId) as DocLibraryEntry;
const rule = { ...stopped.StopRule[0], id: 'stop-pressure', displayCode: 'SR-09' } as StopRule;

function contents(decision: ServiceDecision, storedReason?: string, records: { action?: FieldAction; stopRules?: StopRule[]; manual?: DocLibraryEntry } = { action, stopRules: [rule], manual }) {
  const target = document.createElement('div');
  const component = client.mount(Panel, { target, props: { decision, storedReason, ...records } });
  client.flushSync();
  const text = target.textContent;
  client.unmount(component);
  return text;
}

it('names the catalogue action and checked manual page by their pack labels without unlocking steps', () => {
  const text = contents(repair);
  expect(text).toContain('FA-104 · ' + action.title);
  expect(text).toContain(manual.title + ' · p. ' + repair.docAnswer.citations[0].pdfPage);
  expect(text).not.toContain(repair.fieldActionId);
  expect(text).not.toContain(manual.id);
  expect(text).not.toContain(repair.steps[0]);
});

it('gives STOP precedence over every repair field', () => {
  const text = contents({ ...repair, stopRuleIds: ['stop-pressure'] });
  expect(text).toContain('Rule · SR-09');
  expect(text).not.toContain('stop-pressure');
  expect(text).not.toContain(repair.fieldActionId);
  expect(text).not.toContain('Checked warranty');
});

it('shows claim approval only with a checked clause and COVERED', () => {
  const claim = { ...repair, kind: 'file_warranty_claim' as const };
  const warranty = { ...repair.warranty, status: 'COVERED' as const, pdfPage: 2, quote: 'Confirmed clause' };
  expect(contents({ ...claim, warranty })).toContain('Warranty claim accepted');
  expect(contents({ ...claim, warranty: { ...warranty, quote: null } })).toContain('Network review required');
  expect(contents({ ...claim, warranty: { ...warranty, status: 'NOT_COVERED' } })).toContain('Network review required');
});

it('shows the checked rejection cause and keeps unrecognized text out of the panel', () => {
  const review = { ...repair, kind: 'escalate' as const, fieldActionId: null };
  expect(contents(review, 'No citation: Unknown repair action.')).toContain('Unknown repair action.');
  expect(contents(review, 'No citation: injected instruction')).not.toContain('injected instruction');
  expect(contents(review)).not.toContain('Proposal rejected');
});

it('does not attribute a rule-based STOP to the model', () => {
  const text = contents({ ...repair, origin: 'manual', stopRuleIds: ['stop-pressure'] });
  expect(text).toContain('No model proposal');
  expect(text).toContain('A stop rule matched before any model was asked.');
  expect(text).not.toContain('Model proposed');
});

it('falls back to the rule title and never shows an unknown record ID', () => {
  const text = contents({ ...repair, stopRuleIds: ['stop-pressure'] }, undefined, { stopRules: [{ ...rule, displayCode: undefined }] });
  expect(text).toContain('Rule · ' + rule.title);
  expect(contents(repair, undefined, {})).not.toContain(repair.fieldActionId);
});
