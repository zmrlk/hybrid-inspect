import { expect, it, vi } from 'vitest';
import { observePhotoRequests } from '../../../../src/lib/ai/photoRequests';

it('counts each dispatched image body and leaves text calls and local reads out', async () => {
  const transport = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response());
  const receipt = vi.fn();
  const stop = observePhotoRequests(receipt);
  const endpoint = 'https://example.invalid/model:generateContent';
  const image = { inlineData: { mimeType: 'image/png', data: 'AA==' } };
  const text = { text: 'obciążenie' };
  const body = JSON.stringify({ contents: [{ parts: [text, image] }] });
  const bytes = new TextEncoder().encode(body).length;
  try {
    await fetch('data:image/png;base64,AA==');
    await fetch(endpoint, { method: 'POST', body: JSON.stringify({ contents: [{ parts: [text] }] }) });
    await fetch(endpoint, { method: 'POST', body });
    await fetch(endpoint, { method: 'POST', body });
    expect(receipt.mock.calls).toEqual([[['AA=='], bytes], [['AA=='], bytes]]);
    expect(transport).toHaveBeenCalledTimes(4);
  } finally {
    stop();
    transport.mockRestore();
  }
});
