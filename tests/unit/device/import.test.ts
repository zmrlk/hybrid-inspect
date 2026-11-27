import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  MAX_EXPORT_BYTES, importExportText, importFromDrop, importFromPicker, lineAnchor, type ImportResult,
} from '../../../src/device/import';

const before = readFileSync('public/demo/devices/rb-hp-1-before.txt', 'utf8');
const after = readFileSync('public/demo/devices/rb-hp-1-after.txt', 'utf8');

const fileList = (...files: File[]): FileList => Object.assign([...files], { item: (i: number) => files[i] ?? null }) as unknown as FileList;
const drop = (...files: File[]) => {
  let prevented = false;
  const event = { dataTransfer: { files: fileList(...files) }, preventDefault: () => { prevented = true; } } as unknown as DragEvent;
  return { event, prevented: () => prevented };
};
const picker = (...files: File[]) => {
  const input = document.createElement('input');
  input.type = 'file';
  Object.defineProperty(input, 'files', { value: fileList(...files) });
  return input;
};
const file = (text: string, name = 'rb-hp-1-before.txt') => new File([text], name, { type: 'text/plain' });
const value = (r: ImportResult) => {
  if (!r.ok) throw new Error(r.message);
  return r.value;
};

describe('RB-HP-1 export import', () => {
  it('drop and picker return the same readings with the file as source', async () => {
    const d = drop(file(before));
    const fromDrop = value(await importFromDrop(d.event));
    const fromPicker = value(await importFromPicker(picker(file(before))));
    expect(d.prevented()).toBe(true);
    expect(fromDrop).toEqual(fromPicker);
    expect(fromDrop.source).toEqual({ kind: 'file', name: 'rb-hp-1-before.txt' });
    expect(fromDrop.identify.model).toBe('AW-9');
    expect(fromDrop.readings.find((r) => r.key === 'fault.active')?.value).toBe('E-HP');
  });

  it('every reading points at the line it came from', () => {
    for (const text of [before, after]) {
      const x = value(importExportText(text, { kind: 'file', name: 'x.txt' }));
      expect(x.readings.length).toBeGreaterThan(10);
      for (const r of x.readings) expect(x.lines[r.line - 1]).toBe(`read.${r.key}=${r.value}`);
    }
    const x = value(importExportText(before, { kind: 'file', name: 'x.txt' }));
    expect(x.readings.find((r) => r.key === 'state.mode')?.line).toBe(8);
    expect(lineAnchor(8)).toBe('rb-line-8');
  });

  it('keeps site data apart from readings', () => {
    const x = value(importExportText(before, { kind: 'file', name: 'x.txt' }));
    expect(x.readings.some((r) => r.key.startsWith('wifi') || r.value.includes('river-corn'))).toBe(false);
    expect(x.siteData.map((e) => `${e.section}.${e.key}`)).toEqual(
      ['config.wifi.ssid', 'config.wifi.password', 'config.site.gps', 'note.installer'],
    );
  });

  it('a malformed entry reports its line', () => {
    const lines = before.split('\n');
    lines[11] = 'read.sensor.outdoor_c 3.5';
    const r = importExportText(lines.join('\n'), { kind: 'file', name: 'x.txt' });
    expect(r).toEqual({ ok: false, line: 12, message: 'Line 12: expected <section>.<key>=<value>.' });
  });

  it('an empty file, another format or several files create nothing', async () => {
    expect(await importFromPicker(picker(file('')))).toMatchObject({ ok: false, line: null, message: 'The file is empty.' });
    expect(importExportText('  \n\n', { kind: 'file', name: 'x' })).toMatchObject({ ok: false, message: 'The file is empty.' });
    expect(await importFromDrop(drop(file('{"model":"AW-9"}', 'x.json')).event)).toMatchObject({
      ok: false, line: 1, message: 'This is not an RB-HP-1 export.',
    });
    expect(await importFromDrop(drop(file(before), file(after)).event)).toMatchObject({ ok: false, message: 'Choose one export file at a time.' });
    expect(await importFromDrop(drop().event)).toMatchObject({ ok: false, message: 'No file was selected.' });
    expect(await importFromPicker(picker(file('x'.repeat(MAX_EXPORT_BYTES + 1))))).toMatchObject({ ok: false, line: null });
  });

  it('an unsupported version names line 1', () => {
    expect(importExportText(before.replace('EXPORT 1', 'EXPORT 2'), { kind: 'file', name: 'x' })).toEqual({
      ok: false, line: 1, message: 'Line 1: unsupported version 2.',
    });
  });
});
