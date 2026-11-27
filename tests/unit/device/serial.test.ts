import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { importExportText, type ImportResult } from '../../../src/device/import';
import {
  END_MARKER, EXPORT_COMMAND, extractExport, readExportFromPort, readExportFromSerial, type SerialPortLike,
} from '../../../src/device/serial';

const before = readFileSync('public/demo/devices/rb-hp-1-before.txt', 'utf8');
const sketch = readFileSync('firmware/rb-hp-1/rb-hp-1.ino', 'utf8');

/** What the sketch prints for `export`: every line with CRLF (Serial.println), then the end marker. */
const boardOutput = (text: string) => text.replace(/\n$/, '').split('\n').map((l) => `${l}\r\n`).join('') + `${END_MARKER}\r\n`;

/** A fake board: answers `export` with `reply` in small chunks, records everything written to it. */
function fakePort(reply: (written: string[]) => string | null, opts: { info?: object; openFails?: boolean; closeAfter?: number } = {}) {
  const written: string[] = [];
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  let sentChunks = 0;
  const port: SerialPortLike & { closed: boolean } = {
    closed: false,
    readable: new ReadableStream<Uint8Array>({ start: (c) => { controller = c; } }),
    writable: new WritableStream<Uint8Array>({
      write(chunk) {
        written.push(new TextDecoder().decode(chunk));
        const out = reply(written);
        if (out === null) return;
        const bytes = new TextEncoder().encode(out);
        for (let i = 0; i < bytes.length; i += 7) {
          if (opts.closeAfter !== undefined && sentChunks++ >= opts.closeAfter) { controller.close(); return; }
          controller.enqueue(bytes.slice(i, i + 7));
        }
      },
    }),
    open: async () => { if (opts.openFails) throw new Error('busy'); },
    close: async () => { port.closed = true; },
    getInfo: () => opts.info ?? {},
  };
  return { port, written };
}

const value = (r: ImportResult) => {
  if (!r.ok) throw new Error(r.message);
  return r.value;
};

afterEach(() => vi.unstubAllGlobals());

describe('RB-HP-1 over Web Serial', () => {
  it('a board and the file with the same content give the same readings', async () => {
    const { port, written } = fakePort(() => `boot: rb-hp-1 ready\r\n${boardOutput(before)}`, { info: { usbVendorId: 0x303a, usbProductId: 0x1001 } });
    const serial = value(await readExportFromPort(port));
    const file = value(importExportText(before, { kind: 'file', name: 'rb-hp-1-before.txt' }));
    expect(serial.readings).toEqual(file.readings);
    expect(serial.identify).toEqual(file.identify);
    expect(serial.lines).toEqual(file.lines);
    expect(serial.source).toEqual({ kind: 'serial', port: 'USB 303a:1001' });
    expect(written).toEqual([EXPORT_COMMAND]);
    expect(port.closed).toBe(true);
  });

  it('the firmware sketch embeds exactly the demo export file', () => {
    const m = /R"RBHP\(\n([\s\S]*?)\)RBHP"/.exec(sketch);
    expect(m?.[1]).toBe(before);
  });

  it('the firmware answers only read commands', () => {
    const commands = [...sketch.matchAll(/strcmp\(cmd, "([^"]+)"\)/g)].map((m) => m[1]);
    expect(commands.sort()).toEqual(['export', 'identify']);
  });

  it('resends the command when a board that resets on open misses the first one', async () => {
    const { port, written } = fakePort((w) => (w.length < 2 ? null : boardOutput(before)));
    value(await readExportFromPort(port, { retryMs: 5 }));
    expect(written).toEqual([EXPORT_COMMAND, EXPORT_COMMAND]);
  });

  it('a malformed line from the board points to its line', async () => {
    const broken = before.replace('read.sensor.fan_rpm=420', 'read.sensor.fan_rpm 420');
    const r = await readExportFromPort(fakePort(() => boardOutput(broken)).port);
    const line = broken.split('\n').indexOf('read.sensor.fan_rpm 420') + 1;
    expect(r).toEqual({ ok: false, line, message: `Line ${line}: expected <section>.<key>=<value>.` });
  });

  it('an unplugged cable ends the read with a file fallback and closes the port', async () => {
    const { port } = fakePort(() => boardOutput(before), { closeAfter: 3 });
    const r = await readExportFromPort(port);
    expect(r).toEqual({ ok: false, line: null, message: 'The device was disconnected. Load the export file instead.' });
    expect(port.closed).toBe(true);
  });

  it('a silent device times out', async () => {
    const r = await readExportFromPort(fakePort(() => null).port, { timeoutMs: 30, retryMs: 10 });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.message).toMatch(/did not send an RB-HP-1 export in time/);
  });

  it('a busy port and a browser without Web Serial fail without a card', async () => {
    expect((await readExportFromPort(fakePort(() => null, { openFails: true }).port)).ok).toBe(false);
    vi.stubGlobal('navigator', {});
    expect(await readExportFromSerial()).toEqual({ ok: false, line: null, message: expect.stringMatching(/cannot connect to devices/) });
  });

  it('extractExport waits for the end marker and drops the boot log', () => {
    expect(extractExport('noise\r\nRB-HP-1 EXPORT 1\r\nidentify.model=AW-9\r\n')).toBeNull();
    expect(extractExport(`noise\r\nRB-HP-1 EXPORT 1\r\nidentify.model=AW-9\r\n${END_MARKER}\r\n`)).toBe('RB-HP-1 EXPORT 1\nidentify.model=AW-9\n');
  });
});
