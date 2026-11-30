import { afterEach, expect, it, vi } from 'vitest';

vi.mock('../../../../contracts/examples/case-1-heat-pump-fix-on-site.json', async importOriginal => {
  const { default: example } = await importOriginal<{ default: typeof import('../../../../contracts/examples/case-1-heat-pump-fix-on-site.json') }>();
  return { default: { ...example, WorkOrder: example.WorkOrder.map(order => ({
    ...order, site: { ...order.site, contactName: 'Example Training Contact' },
  })) } };
});

vi.mock('../../../../src/ai/reply-draft/reply', async importOriginal => {
  const reply = await importOriginal<typeof import('../../../../src/ai/reply-draft/reply')>();
  return { ...reply, runReplyDraft: async (input: import('../../../../src/ai/reply-draft/reply').ReplyDraftInput) => ({
    ...reply.manualDraft(input.sharedCase.id), text: 'Update for Example Training Contact.',
  }) };
});

afterEach(() => document.body.replaceChildren());

it('flags a model reply containing the current work order contact in the live probe', async () => {
  document.body.innerHTML = '<button id="run"></button><pre id="result"></pre>';
  await import('../../../../src/ai/reply-draft/live');
  document.getElementById('run')!.click();
  const result = document.getElementById('result')!;
  await vi.waitFor(() => expect(result.dataset.state).toBe('done'));
  const rows = JSON.parse(result.textContent!) as { issues: { code: string }[] }[];
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) expect(row.issues).toContainEqual(expect.objectContaining({ code: 'contact_data' }));
});
