// @ts-expect-error The client entry exposes the public Svelte API without a declaration file.
import * as client from '../../../../../node_modules/svelte/src/index-client.js';
import { expect, it } from 'vitest';
import type { ServiceDecision } from '../../../../../src/domain';
import Panel from '../../../../../src/screens/tech/decision/proposal/ProposalPanel.svelte';
import example from '../../../../../contracts/examples/case-1-heat-pump-fix-on-site.json';

const repair = example.SharedCase[0].decision as ServiceDecision;

function contents(decision: ServiceDecision, storedReason?: string) {
  const target = document.createElement('div');
  const component = client.mount(Panel, { target, props: { decision, storedReason } });
  client.flushSync();
  const text = target.textContent;
  client.unmount(component);
  return text;
}

it('identifies the catalogue action and checked manual page without unlocking steps', () => {
  const text = contents(repair);
  expect(text).toContain(repair.fieldActionId);
  expect(text).toContain('p. ' + repair.docAnswer.citations[0].pdfPage);
  expect(text).not.toContain(repair.steps[0]);
});

it('gives STOP precedence over every repair field', () => {
  const text = contents({ ...repair, stopRuleIds: ['stop-pressure'] });
  expect(text).toContain('stop-pressure');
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
