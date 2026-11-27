import { afterEach, describe, expect, it, vi } from 'vitest';
import { InvalidModelOutputError } from '../../../src/lib/contracts.validate';
import { CloudError, runCloud, toCloudError } from '../../../src/lib/cloud/resilience';
import { ToolRoundsExceededError } from '../../../src/lib/cloud/tools';

const aiError = (code: string, status?: number, message = 'AI: request failed') =>
  Object.assign(new Error(message), { name: 'FirebaseError', code, customErrorData: status === undefined ? undefined : { status } });

describe('toCloudError', () => {
  it.each([
    ['App Check or project refusal (403)', aiError('fetch-error', 403, 'USER_PROJECT_DENIED'), 'access_denied', false],
    ['missing App Check token (401)', aiError('fetch-error', 401), 'access_denied', false],
    ['AI Logic API not enabled', aiError('api-not-enabled'), 'access_denied', false],
    ['quota (429)', aiError('fetch-error', 429), 'rate_limited', true],
    ['offline fetch', new TypeError('Failed to fetch'), 'network', true],
    ['fetch error without HTTP status', aiError('fetch-error'), 'network', true],
    ['aborted request', Object.assign(new Error('aborted'), { name: 'AbortError' }), 'timeout', true],
    ['missing API key', aiError('no-api-key'), 'not_configured', false],
    ['answer outside the contract', new InvalidModelOutputError('bad', '{}'), 'invalid_output', true],
    ['too many tool rounds', new ToolRoundsExceededError(), 'invalid_output', true],
    ['server error (500)', aiError('fetch-error', 500), 'unknown', true],
  ])('maps %s', (_, e, kind, retryable) => {
    const c = toCloudError(e);
    expect(c).toMatchObject({ kind, retryable });
    expect(c.message).toMatch(/^[A-Z]/);
    expect(c.cause).toBe(e);
  });
});

describe('runCloud', () => {
  afterEach(() => vi.useRealTimers());

  it('returns the task result', async () => {
    expect(await runCloud(async () => 42)).toBe(42);
  });

  it('allows one analysis at a time and frees the slot after a failure', async () => {
    let release!: () => void;
    const first = runCloud(() => new Promise<void>((r) => { release = r; }));
    await expect(runCloud(async () => 1)).rejects.toMatchObject({ kind: 'busy', retryable: false });
    release();
    await first;
    await expect(runCloud(async () => { throw aiError('fetch-error', 429); })).rejects.toMatchObject({ kind: 'rate_limited' });
    expect(await runCloud(async () => 'free')).toBe('free');
  });

  it('times out a hanging request', async () => {
    vi.useFakeTimers();
    const run = runCloud(() => new Promise(() => {}), 1000);
    vi.advanceTimersByTime(1000);
    await expect(run).rejects.toBeInstanceOf(CloudError);
    await expect(run).rejects.toMatchObject({ kind: 'timeout' });
  });
});
