/**
 * Reads an RB-HP-1 export from a controller board over Web Serial (Chrome desktop) and hands it to
 * the same {@link importExportText} the file import uses, so a board and a file with the same
 * content give the same readings.
 *
 * Read-only by construction: the only bytes ever sent are {@link EXPORT_COMMAND}. The board answers
 * with the export followed by {@link END_MARKER}; output before the export header (boot log) and
 * the marker itself are dropped, so the text passed on is exactly what an exported file contains.
 */
import { MAX_EXPORT_BYTES, importExportText, type ImportResult } from '../import';
import { EXPORT_FORMAT } from '../../domain/device-profile';

export const BAUD_RATE = 115200;
export const EXPORT_COMMAND = 'export\n';
export const END_MARKER = `# ${EXPORT_FORMAT} END`;

/** The subset of the Web Serial `SerialPort` this module uses; TypeScript's DOM lib has none. */
export interface SerialPortLike {
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  getInfo?(): { usbVendorId?: number; usbProductId?: number };
}

interface SerialLike {
  requestPort(options?: object): Promise<SerialPortLike>;
}

const serialApi = (): SerialLike | undefined =>
  (globalThis.navigator as (Navigator & { serial?: SerialLike }) | undefined)?.serial;

export const isSerialSupported = (): boolean => serialApi() !== undefined;

export interface SerialReadOptions {
  /** Total time to wait for a complete export. */
  timeoutMs?: number;
  /** The command is sent again at this interval until the header arrives; boards that reset on open miss the first one. */
  retryMs?: number;
}

const fail = (message: string): ImportResult => ({ ok: false, line: null, message });

export function portLabel(port: SerialPortLike): string {
  const info = port.getInfo?.() ?? {};
  const hex = (n: number) => n.toString(16).padStart(4, '0');
  return info.usbVendorId !== undefined && info.usbProductId !== undefined
    ? `USB ${hex(info.usbVendorId)}:${hex(info.usbProductId)}`
    : 'Serial port';
}

/** Extracts the export from raw serial output, or null while it is still incomplete. */
export function extractExport(buffer: string): string | null {
  const start = buffer.search(new RegExp(`^${EXPORT_FORMAT} EXPORT `, 'm'));
  if (start < 0) return null;
  const end = buffer.indexOf(`\n${END_MARKER}`, start);
  return end < 0 ? null : buffer.slice(start, end + 1).replace(/\r\n/g, '\n');
}

/** Opens `port`, requests one export, closes the port and validates the export. */
export async function readExportFromPort(port: SerialPortLike, options: SerialReadOptions = {}): Promise<ImportResult> {
  const { timeoutMs = 8000, retryMs = 1500 } = options;
  try {
    await port.open({ baudRate: BAUD_RATE });
  } catch {
    return fail('Cannot open the device port. Close other apps using it, or load the export file instead.');
  }
  const reader = port.readable?.getReader();
  const writer = port.writable?.getWriter();
  let retry: ReturnType<typeof setInterval> | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    if (!reader || !writer) return fail('The device port cannot be read. Load the export file instead.');
    const command = new TextEncoder().encode(EXPORT_COMMAND);
    let buffer = '';
    const send = () => writer.write(command).catch(() => undefined);
    await send();
    retry = setInterval(() => { if (!buffer.includes(`${EXPORT_FORMAT} EXPORT `)) void send(); }, retryMs);
    const timedOut = new Promise<'timeout'>((resolve) => { timeout = setTimeout(() => resolve('timeout'), timeoutMs); });
    const decoder = new TextDecoder();
    for (;;) {
      const chunk = await Promise.race([reader.read(), timedOut]);
      if (chunk === 'timeout') return fail('The device did not send an RB-HP-1 export in time. Load the export file instead.');
      if (chunk.done) return fail('The device was disconnected. Load the export file instead.');
      buffer += decoder.decode(chunk.value, { stream: true });
      const text = extractExport(buffer);
      if (text !== null) return importExportText(text, { kind: 'serial', port: portLabel(port) });
      if (buffer.length > MAX_EXPORT_BYTES) return fail('The device sent more data than an RB-HP-1 export holds.');
    }
  } catch {
    return fail('The device was disconnected. Load the export file instead.');
  } finally {
    clearInterval(retry);
    clearTimeout(timeout);
    await reader?.cancel().catch(() => undefined);
    reader?.releaseLock();
    writer?.releaseLock();
    await port.close().catch(() => undefined);
  }
}

/** Asks the user to pick a port (needs a user gesture) and reads one export from it. */
export async function readExportFromSerial(options?: SerialReadOptions): Promise<ImportResult> {
  const serial = serialApi();
  if (!serial) return fail('This browser cannot connect to devices. Use Chrome on a laptop, or load the export file.');
  let port: SerialPortLike;
  try {
    port = await serial.requestPort();
  } catch {
    return fail('No device was selected.');
  }
  return readExportFromPort(port, options);
}
