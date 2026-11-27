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

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 bytes sent';
  if (bytes < 1024) return `${bytes} bytes sent`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB sent`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB sent`;
}
