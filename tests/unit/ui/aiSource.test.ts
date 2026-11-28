import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bytesLabel, formatBytes, sourceLabel, formatDuration } from '../../../src/lib/components/aiSource';

describe('AI source label', () => {
  it('maps every origin to its own label', () => {
    expect(sourceLabel('on_device')).toBe('On device');
    expect(sourceLabel('in_cloud')).toBe('Cloud');
    expect(sourceLabel('manual')).toBe('Manual');
    expect(sourceLabel('demo_fixture')).toBe('Demo fixture');
  });

  it('is never hard-coded in the bar: the label comes from run.origin', () => {
    const bar = readFileSync('src/lib/components/AiSourceBar.svelte', 'utf8');
    expect(bar).toContain('{sourceLabel(run.origin)}');
    for (const label of ['On device', 'Cloud', 'Manual', 'Demo fixture']) expect(bar).not.toContain(`>${label}<`);
  });

  it('never guesses bytes for a cloud call', () => {
    expect(bytesLabel('in_cloud', undefined)).toBeNull();
    expect(bytesLabel('in_cloud', 4096)).toBe('4.0 KB sent');
    expect(bytesLabel('on_device', undefined)).toBe('0 bytes sent');
    expect(bytesLabel('demo_fixture', undefined)).toBe('0 bytes sent');
  });

  it('formats bytes sent', () => {
    expect(formatBytes(0)).toBe('0 bytes sent');
    expect(formatBytes(512)).toBe('512 bytes sent');
    expect(formatBytes(2048)).toBe('2.0 KB sent');
  });
});

describe('formatDuration', () => {
  it('says <0.1 s instead of rounding a real run down to 0.0 s', () => {
    expect(formatDuration(0)).toBe('<0.1 s');
    expect(formatDuration(99)).toBe('<0.1 s');
    expect(formatDuration(100)).toBe('0.1 s');
    expect(formatDuration(48_300)).toBe('48.3 s');
  });
});
