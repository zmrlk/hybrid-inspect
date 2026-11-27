import { InvalidModelOutputError } from '../contracts.validate';
import { ToolRoundsExceededError } from './tools';

export type CloudErrorKind =
  | 'busy' | 'timeout' | 'access_denied' | 'rate_limited' | 'network' | 'not_configured' | 'disabled' | 'invalid_output' | 'unknown';

const MESSAGES: Record<CloudErrorKind, string> = {
  busy: 'A cloud analysis is already running. Wait for it to finish.',
  timeout: 'The cloud took too long to answer. Try again.',
  access_denied: 'The cloud refused the request: this app could not be verified (App Check) or cloud AI is not enabled for the project.',
  rate_limited: 'The cloud is busy right now. Wait a moment and try again.',
  network: 'No connection to the cloud. Check the network and try again.',
  not_configured: 'Cloud AI is not configured for this build.',
  disabled: 'Cloud escalation is switched off. The local result is still available.',
  invalid_output: 'The cloud answer did not match the warranty document. Try again or review the case manually.',
  unknown: 'The cloud request failed. Try again.',
};

const RETRYABLE: ReadonlySet<CloudErrorKind> = new Set(['timeout', 'rate_limited', 'network', 'invalid_output', 'unknown']);

/** Cloud failure with an English message for the user and whether a retry can help. */
export class CloudError extends Error {
  readonly retryable: boolean;
  constructor(readonly kind: CloudErrorKind, readonly cause?: unknown) {
    super(MESSAGES[kind]);
    this.name = 'CloudError';
    this.retryable = RETRYABLE.has(kind);
  }
}

/** Maps SDK, network and validation errors to a {@link CloudError}. */
export function toCloudError(e: unknown): CloudError {
  if (e instanceof CloudError) return e;
  if (e instanceof InvalidModelOutputError || e instanceof ToolRoundsExceededError) return new CloudError('invalid_output', e);
  const err = e as { code?: string; message?: string; name?: string; customErrorData?: { status?: number } };
  const status = err?.customErrorData?.status;
  const message = String(err?.message ?? '');
  if (status === 401 || status === 403 || err?.code === 'api-not-enabled') return new CloudError('access_denied', e);
  if (status === 429) return new CloudError('rate_limited', e);
  if (/no-api-key|no-project-id|no-app-id|not configured/i.test(`${err?.code} ${message}`)) return new CloudError('not_configured', e);
  if (err?.name === 'AbortError' || /timed? ?out|timeout/i.test(message)) return new CloudError('timeout', e);
  if (e instanceof TypeError || (err?.code === 'fetch-error' && status === undefined)) return new CloudError('network', e);
  return new CloudError('unknown', e);
}

/** UTF-8 size of a request body as the SDK serializes it, images included as base64. */
export function jsonBytes(body: unknown): number {
  return new TextEncoder().encode(JSON.stringify(body)).length;
}

export const CLOUD_TIMEOUT_MS = 60_000;

let active = false;

/**
 * Runs one cloud task at a time with a timeout. Never retries on its own: the UI offers a
 * retry when `error.retryable` is true.
 * @throws CloudError
 */
export async function runCloud<T>(task: () => Promise<T>, timeoutMs = CLOUD_TIMEOUT_MS): Promise<T> {
  if (active) throw new CloudError('busy');
  active = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      task(),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new CloudError('timeout')), timeoutMs); }),
    ]);
  } catch (e) {
    throw toCloudError(e);
  } finally {
    clearTimeout(timer);
    active = false;
  }
}
