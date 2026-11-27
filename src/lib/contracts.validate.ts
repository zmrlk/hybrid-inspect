import {
  FINDING_KINDS, GRID_CELLS, PHOTO_CHECKS, PRIVACY_STATES, SEVERITIES, WARRANTY_STATUSES,
  type LocalReview, type PartLine, type PrivacyFinding, type ServiceCard, type WarrantyVerdict,
} from './contracts';

/** Model output that is not valid JSON or does not match the contract. `raw` keeps the original input for logs and retries. */
export class InvalidModelOutputError extends Error {
  readonly raw: unknown;
  constructor(message: string, raw: unknown) {
    super(message);
    this.name = 'InvalidModelOutputError';
    this.raw = raw;
  }
}

type Obj = Record<string, unknown>;

function fail(path: string, expected: string): never {
  throw new Error(`${path}: expected ${expected}`);
}

function obj(v: unknown, path: string): Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Obj) : fail(path, 'object');
}

function str(v: unknown, path: string): string {
  return typeof v === 'string' ? v : fail(path, 'string');
}

function strOrNull(v: unknown, path: string): string | null {
  return v === null ? null : str(v, path);
}

function num(v: unknown, path: string): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fail(path, 'number');
}

function oneOf<T extends string>(values: readonly T[], v: unknown, path: string): T {
  return values.includes(v as T) ? (v as T) : fail(path, values.join(' | '));
}

function arr<T>(v: unknown, path: string, item: (x: unknown, p: string) => T): T[] {
  return Array.isArray(v) ? v.map((x, i) => item(x, `${path}[${i}]`)) : fail(path, 'array');
}

function card(v: unknown, path: string): ServiceCard {
  const o = obj(v, path);
  return {
    equipment: strOrNull(o.equipment, `${path}.equipment`),
    serialNumber: strOrNull(o.serialNumber, `${path}.serialNumber`),
    symptom: strOrNull(o.symptom, `${path}.symptom`),
    workDone: strOrNull(o.workDone, `${path}.workDone`),
    nextStep: strOrNull(o.nextStep, `${path}.nextStep`),
    severity: o.severity === null ? null : oneOf(SEVERITIES, o.severity, `${path}.severity`),
  };
}

function finding(v: unknown, path: string): PrivacyFinding {
  const o = obj(v, path);
  return {
    kind: oneOf(FINDING_KINDS, o.kind, `${path}.kind`),
    description: str(o.description, `${path}.description`),
    cell: o.cell === null ? null : oneOf(GRID_CELLS, o.cell, `${path}.cell`),
  };
}

function part(v: unknown, path: string): PartLine {
  const o = obj(v, path);
  return {
    partNumber: str(o.partNumber, `${path}.partNumber`),
    name: str(o.name, `${path}.name`),
    inStock: num(o.inStock, `${path}.inStock`),
    priceEur: num(o.priceEur, `${path}.priceEur`),
  };
}

// Builds a fresh object field by field, so extra keys from the model are dropped rather than passed on.
function parse<T>(x: unknown, build: (o: Obj) => T): T {
  try {
    return build(obj(typeof x === 'string' ? JSON.parse(x) : x, '$'));
  } catch (e) {
    throw new InvalidModelOutputError(e instanceof Error ? e.message : String(e), x);
  }
}

/** Accepts a JSON string or an already parsed value. */
export function parseLocalReview(x: unknown): LocalReview {
  return parse(x, (o) => ({
    photoCheck: oneOf(PHOTO_CHECKS, o.photoCheck, '$.photoCheck'),
    privacy: oneOf(PRIVACY_STATES, o.privacy, '$.privacy'),
    findings: arr(o.findings, '$.findings', finding),
    card: card(o.card, '$.card'),
  }));
}

/** Accepts a JSON string or an already parsed value. */
export function parseWarrantyVerdict(x: unknown): WarrantyVerdict {
  return parse(x, (o) => ({
    status: oneOf(WARRANTY_STATUSES, o.status, '$.status'),
    reason: str(o.reason, '$.reason'),
    pdfPage: o.pdfPage === null ? null : num(o.pdfPage, '$.pdfPage'),
    quote: strOrNull(o.quote, '$.quote'),
    parts: arr(o.parts, '$.parts', part),
    repairSteps: arr(o.repairSteps, '$.repairSteps', str),
    missingEvidence: arr(o.missingEvidence, '$.missingEvidence', str),
  }));
}
