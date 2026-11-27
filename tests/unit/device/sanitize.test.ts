import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { importExportText, type ImportedExport } from '../../../src/device/import';
import { REMOVED, WITHHELD, sanitizeExport, type NoteExtractor } from '../../../src/device/sanitize/sanitize';

const before = readFileSync('public/demo/devices/rb-hp-1-before.txt', 'utf8');
const SECRETS = ['HALDEN-HOME-5G', 'river-corn-4417', '52.10000', '21.00000', 'Mira', 'Halden', '555-0142'];

const imported = (text = before): ImportedExport => {
  const r = importExportText(text, { kind: 'file', name: 'rb-hp-1-before.txt' });
  if (!r.ok) throw new Error(r.message);
  return r.value;
};

const lineOf = (key: string) => before.split('\n').findIndex((l) => l.startsWith(`${key}=`)) + 1;
const NOTE = lineOf('note.installer');

// A model that copies the whole note back as one fragment.
const echo: NoteExtractor = async (note) => ({ fragments: [note], ms: 5, bytesOut: 10 });
const EDGE_NOTE = 'note.installer=Call Jon Eskil on +47 41 22 33 44, gate code 4471. E-HP returned twice after defrost; flow pump sounded loud.';
const edge = before.replace(/^note\.installer=.*$/m, EDGE_NOTE);

let fetches: string[];
beforeEach(() => {
  fetches = [];
  vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
    fetches.push(String(input));
    return Promise.reject(new Error('network blocked in test'));
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete (window as { LanguageModel?: unknown }).LanguageModel;
});

describe('sanitizeExport', () => {
  it('drops the Wi-Fi password and SSID but keeps fault codes, counters and line numbers', async () => {
    const x = imported();
    const s = await sanitizeExport(x, echo);
    expect(s.lines).toHaveLength(x.lines.length);
    expect(s.lines[x.siteData[1].line - 1]).toBe(`config.wifi.password=${REMOVED}`);
    expect(s.removals).toEqual(expect.arrayContaining([
      { line: lineOf('config.wifi.ssid'), reason: 'wifi_ssid' },
      { line: lineOf('config.wifi.password'), reason: 'wifi_password' },
      { line: lineOf('config.site.gps'), reason: 'coordinates' },
    ]));
    expect(s.readings).toEqual(x.readings);
    for (const r of s.readings) expect(s.lines[r.line - 1]).toBe(`read.${r.key}=${r.value}`);
    expect(s.lines).toContain('read.fault.active=E-HP');
    expect(s.lines).toContain('read.counter.starts=4810');
  });

  it('leaves no installer data in the shareable output even when the model echoes the note', async () => {
    const s = await sanitizeExport(imported(), echo);
    const shared = JSON.stringify(s);
    for (const secret of SECRETS) expect(shared).not.toContain(secret);
    expect(s.lines[NOTE - 1]).toBe(`note.installer=${REMOVED}`);
    expect(s.removals).toContainEqual({ line: NOTE, reason: 'note_personal' });
    expect(s.notes).toEqual([{ line: NOTE, origin: 'on_device', ms: 5, bytesIn: expect.any(Number), bytesOut: 10, error: null }]);
  });

  it('keeps only verbatim technical fragments, so the model cannot add facts', async () => {
    const s = await sanitizeExport(imported(edge), async () => ({
      fragments: ['E-HP returned twice after defrost', 'Replaced the compressor', 'Jon Eskil', 'gate code 4471', 'flow pump sounded loud.'],
      ms: 3,
      bytesOut: 90,
    }));
    expect(s.lines[NOTE - 1]).toBe('note.installer=E-HP returned twice after defrost; flow pump sounded loud.');
    expect(s.removals).toContainEqual({ line: NOTE, reason: 'note_fragment' });
    expect(s.lines.join('\n')).not.toMatch(/Replaced|Jon|Eskil|41 22 33 44|4471/);
  });

  it('gives the model only rule-cleaned text', async () => {
    const seen: string[] = [];
    await sanitizeExport(imported(), async (n) => { seen.push(n); return { fragments: [], ms: 1, bytesOut: 2 }; });
    expect(seen).toHaveLength(1);
    expect(seen[0]).not.toContain('555-0142');
    expect(seen[0]).toContain(REMOVED);
  });

  it('leaves the imported raw export untouched', async () => {
    const x = imported();
    const copy = structuredClone(x);
    await sanitizeExport(x, echo);
    expect(x).toEqual(copy);
    expect(x.lines.join('\n')).toContain('river-corn-4417');
  });

  it('withholds the note when Gemini Nano is missing and makes no network call', async () => {
    const s = await sanitizeExport(imported());
    expect(s.lines[NOTE - 1]).toBe(`note.installer=${WITHHELD}`);
    expect(s.notes[0]).toMatchObject({ origin: null, bytesOut: 0 });
    expect(s.notes[0].error).toMatch(/on-device/i);
    expect(s.removals).toContainEqual({ line: NOTE, reason: 'note_withheld' });
    expect(fetches).toEqual([]);
  });

  it('extracts note fragments through Firebase AI Logic on the device without network traffic', async () => {
    const prompts: unknown[] = [];
    (window as { LanguageModel?: unknown }).LanguageModel = {
      availability: async () => 'available',
      create: async () => ({
        prompt: (messages: unknown) => {
          prompts.push(messages);
          return Promise.resolve(JSON.stringify({ technical: ['Owner Mira Halden asks for a call', 'flow pump sounded loud'] }));
        },
        destroy: () => {},
      }),
    };
    const s = await sanitizeExport(imported(edge));
    expect(prompts).toHaveLength(1);
    expect(JSON.stringify(prompts)).not.toContain('41 22 33 44');
    expect(s.notes[0]).toMatchObject({ origin: 'on_device', error: null });
    expect(s.lines[NOTE - 1]).toBe('note.installer=flow pump sounded loud.');
    expect(fetches).toEqual([]);
  });

  it('withholds the note when the model answer is not the expected JSON', async () => {
    const s = await sanitizeExport(imported(), async () => { throw new SyntaxError('Unexpected token'); });
    expect(s.lines[NOTE - 1]).toBe(`note.installer=${WITHHELD}`);
  });

  it('drops a lower-cased name the model returns, using the note text instead of the answer', async () => {
    const s = await sanitizeExport(imported(edge), async () => ({ fragments: ['jon eskil', 'E-HP returned twice after defrost'], ms: 1, bytesOut: 2 }));
    expect(s.lines[NOTE - 1]).toBe('note.installer=E-HP returned twice after defrost.');
  });

  it('cuts entry codes but keeps fault codes', async () => {
    const seen: string[] = [];
    const text = before.replace(/^note\.installer=.*$/m, 'note.installer=Fault code E-HP. Door code: 12 34, alarm PIN 9876, keybox password is shed-77. Pump OK.');
    await sanitizeExport(imported(text), async (n) => { seen.push(n); return { fragments: [], ms: 1, bytesOut: 2 }; });
    expect(seen[0]).toContain('Fault code E-HP');
    expect(seen[0]).not.toMatch(/12|34|9876|shed-77/);
    expect(seen[0]).toContain('Pump OK.');
  });

  it('drops unknown config keys and cleans phone numbers and e-mails in comments', async () => {
    const text = before
      .replace('# Site data', '# Call +48 600 100 200 or tech@example.invalid. Site data')
      .replace('config.site.gps', 'config.site.owner=Mira Halden\nconfig.site.gps');
    const s = await sanitizeExport(imported(text), echo);
    const shared = s.lines.join('\n');
    for (const secret of [...SECRETS, '600 100 200', 'tech@example.invalid']) expect(shared).not.toContain(secret);
    expect(s.removals).toContainEqual({ line: lineOf('config.site.gps'), reason: 'site_config' });
  });
});
