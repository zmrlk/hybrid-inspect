import type { AiRun, PhotoCheck } from '../../contracts';
import { InvalidModelOutputError } from '../../contracts.validate';
import { downscale } from '../local';
import { blobToPart, generateOnDevice, onDeviceModel } from '../onDevice';
import { measurePhoto, measuredPhotoCheck } from '../photoQuality';

const states = ['readable', 'uncertain', 'absent'] as const;
type ReadState = (typeof states)[number];
type CodeField = 'errorCode' | 'partNumber';
type CodeReading =
  | { status: 'readable'; suggestion: string }
  | { status: 'uncertain' | 'absent'; suggestion: null };

export type PartCodeReview = Record<CodeField, CodeReading>;

const limits = { errorCode: 12, partNumber: 60 } as const;
const fieldSchema = (maxLength: number) => ({
  type: 'object',
  properties: {
    status: { enum: states },
    value: { anyOf: [{ type: 'string', maxLength }, { type: 'null' }] },
  },
  required: ['status', 'value'],
});

const schema = {
  type: 'object',
  properties: { errorCode: fieldSchema(limits.errorCode), partNumber: fieldSchema(limits.partNumber) },
  required: ['errorCode', 'partNumber'],
};

const prompt = `Transcribe two independent identifiers from this equipment photo.
errorCode is the fault code on the equipment display. partNumber is the value explicitly labelled as a part number or P/N.
Never substitute a model, serial number, or contact detail.
For each field: readable means every character is clear and both ends of the identifier are visible.
Copy the exact case, digits and separators. If glare, a cropped label, or similar glyphs prevent an exact reading,
set status to uncertain and value to null. Never infer hidden characters, complete a prefix, or choose between O/0 and I/1 by guessing.
When the identifier is not shown, set status to absent and value to null. Return only the requested JSON.`;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validIdentifier(value: unknown, field: CodeField): value is string {
  return typeof value === 'string' && value.length <= limits[field]
    && /^[a-z0-9]+(?:[._/-][a-z0-9]+)*$/i.test(value)
    && !/^(?:null|none|unknown|unreadable|uncertain|absent|n\/a)$/i.test(value);
}

function readField(input: unknown, field: CodeField, measured: PhotoCheck): CodeReading {
  if (!isObject(input) || !states.includes(input.status as ReadState)
    || !(input.value === null || typeof input.value === 'string')) {
    throw new InvalidModelOutputError(`Invalid ${field} reading`, undefined);
  }
  if (measured !== 'OK') return { status: 'uncertain', suggestion: null };
  if (input.status === 'absent' && input.value === null) return { status: 'absent', suggestion: null };
  if (input.status === 'readable' && validIdentifier(input.value, field)) {
    return { status: 'readable', suggestion: input.value };
  }
  return { status: 'uncertain', suggestion: null };
}

/** Returns local suggestions only. The shared guard rejects any other SDK inference source. */
export async function readPartCode(image: Blob, approvedPartNumbers: readonly string[] = []): Promise<AiRun<PartCodeReview> & { measured: PhotoCheck }> {
  const started = performance.now();
  const model = onDeviceModel(schema);
  const small = await downscale(image);
  const [metrics, part] = await Promise.all([measurePhoto(small), blobToPart(small)]);
  const measured = measuredPhotoCheck(metrics);
  const { text } = await generateOnDevice(model, [part, { type: 'text', text: prompt }]);
  let reply: unknown;
  try {
    reply = JSON.parse(text);
  } catch {
    throw new InvalidModelOutputError('Expected JSON for the part and display reading', undefined);
  }
  if (!isObject(reply)) throw new InvalidModelOutputError('Expected a part and display reading', undefined);
  const partReading = readField(reply.partNumber, 'partNumber', measured);
  // An exact catalogue match still needs visual confirmation by the technician.
  const ambiguous = partReading.status === 'readable' && (
    !approvedPartNumbers.includes(partReading.suggestion) || approvedPartNumbers.some(
      number => number !== partReading.suggestion && number.startsWith(partReading.suggestion),
    )
  );
  const data: PartCodeReview = {
    errorCode: readField(reply.errorCode, 'errorCode', measured),
    partNumber: ambiguous ? { status: 'uncertain', suggestion: null } : partReading,
  };
  return { data, measured, origin: 'on_device', ms: Math.round(performance.now() - started) };
}

/** Takes the exact identifier checked by the technician, independently of the photo and model. */
export function confirmIdentifier(field: CodeField, entered: string): { value: string; origin: 'manual' } {
  const value = entered.trim();
  if (!validIdentifier(value, field)) throw new RangeError(`Enter a complete ${field}`);
  return { value, origin: 'manual' };
}
