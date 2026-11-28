import type { AiOrigin } from '../contracts';

const LABELS: Record<AiOrigin, string> = {
  on_device: 'On device',
  in_cloud: 'Cloud',
  manual: 'Manual',
  demo_fixture: 'Demo fixture',
};

/** The only way the UI names an AI source: derived from `AiRun.origin`, never set by a screen. */
export function sourceLabel(origin: AiOrigin): string {
  return LABELS[origin];
}

/**
 * Bytes as reported by the gateway. Only cloud calls send data, so a missing count means zero
 * elsewhere; for a cloud call without a count nothing is shown rather than a guess.
 */
export function bytesLabel(origin: AiOrigin, bytesSent: number | undefined): string | null {
  if (bytesSent === undefined) return origin === 'in_cloud' ? null : formatBytes(0);
  return formatBytes(bytesSent);
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 bytes sent';
  if (bytes < 1024) return `${bytes} bytes sent`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB sent`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB sent`;
}

/** Run time for a source badge; under 0.1 s it says so instead of rounding to 0.0 s. */
export function formatDuration(ms: number): string {
  return ms < 100 ? '<0.1 s' : `${(ms / 1000).toFixed(1)} s`;
}
