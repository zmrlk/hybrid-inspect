import type { AiOrigin } from '../contracts';
import { defineStrings, locale, t } from '../i18n/index.svelte';

const upload = defineStrings({
  en: { uploaded: (amount: string) => amount + ' uploaded', unknown: 'Upload size unavailable' },
  pl: { uploaded: (amount: string) => 'Przesłano ' + amount, unknown: 'Rozmiar wysyłki niedostępny' },
});

/** Exact request-body bytes for comparison with the browser network log. */
export function photoUploadLabel(bytes: number | null): string {
  return bytes === null ? upload.unknown : upload.uploaded(t('ai.bytes', bytes));
}

/** The only way the UI names an AI source: derived from `AiRun.origin`, never set by a screen. */
export function sourceLabel(origin: AiOrigin): string {
  return t(`ai.source.${origin}`);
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
  if (bytes < 1024) return t('ai.bytesSent', t('ai.bytes', bytes));
  if (bytes < 1024 * 1024) return t('ai.bytesSent', `${decimal(bytes / 1024, 1)} KB`);
  return t('ai.bytesSent', `${decimal(bytes / 1024 / 1024, 2)} MB`);
}

/** Run time for a source badge; under 0.1 s it says so instead of rounding to 0.0 s. */
export function formatDuration(ms: number): string {
  return ms < 100 ? `<${decimal(0.1, 1)} s` : `${decimal(ms / 1000, 1)} s`;
}

function decimal(value: number, digits: number): string {
  return value.toLocaleString(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false });
}
