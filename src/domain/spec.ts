/**
 * Declarative field specs. One spec per persisted type yields its TypeScript type (`Infer`),
 * a strict boundary validator (`parse`) and its JSON Schema for iOS (`toJsonSchema`), so the
 * three cannot drift apart.
 */

export type Spec =
  | { kind: 'string'; minLength?: number; maxLength?: number; pattern?: string; format?: 'date-time' | 'date' }
  | { kind: 'number'; min?: number; integer?: boolean }
  | { kind: 'boolean' }
  | { kind: 'enum'; values: readonly string[] }
  | { kind: 'nullable'; inner: Spec }
  | { kind: 'array'; items: Spec; minItems?: number }
  | { kind: 'object'; fields: Record<string, Spec>; optionalKeys: readonly string[] }
  | { kind: 'record'; keys: readonly string[]; value: Spec; partial: boolean }
  | { kind: 'bytes' };

type ObjectValue<F, Optional> =
  { [K in Exclude<keyof F, Optional>]: Infer<F[K]> } &
  { [K in Extract<keyof F, Optional>]?: Infer<F[K]> };

export type Infer<S> = S extends { kind: 'string' }
  ? string
  : S extends { kind: 'number' }
    ? number
    : S extends { kind: 'boolean' }
      ? boolean
      : S extends { kind: 'enum'; values: readonly (infer V)[] }
        ? V
        : S extends { kind: 'nullable'; inner: infer I }
          ? Infer<I> | null
          : S extends { kind: 'array'; items: infer I }
            ? Infer<I>[]
            : S extends { kind: 'object'; fields: infer F; optionalKeys: readonly (infer O)[] }
              ? ObjectValue<F, O>
              : S extends { kind: 'record'; keys: readonly (infer K extends string)[]; value: infer V; partial: true }
                ? Partial<Record<K, Infer<V>>>
                : S extends { kind: 'record'; keys: readonly (infer K extends string)[]; value: infer V }
                  ? Record<K, Infer<V>>
                  : S extends { kind: 'bytes' }
                    ? Uint8Array
                    : never;

const ISO_DATE = '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}(:\\d{2}(\\.\\d{1,9})?)?Z$';
const ISO_DAY = '^\\d{4}-\\d{2}-\\d{2}$';
export const ID_PATTERN = '^[A-Za-z0-9_-]{1,64}$';

export const str = (minLength = 0, maxLength?: number) => ({ kind: 'string', minLength, maxLength }) as const;
/** ISO 8601 timestamp in UTC, e.g. `2026-11-28T09:15:00Z`. */
export const isoDate = () => ({ kind: 'string', pattern: ISO_DATE, format: 'date-time' }) as const;
/** Calendar day, e.g. `2026-03-14`. */
export const isoDay = () => ({ kind: 'string', pattern: ISO_DAY, format: 'date' }) as const;
/** Opaque identifier; Firestore document ids fit the pattern. */
export const id = () => ({ kind: 'string', pattern: ID_PATTERN }) as const;
export const num = (min?: number) => ({ kind: 'number', min }) as const;
export const int = (min?: number) => ({ kind: 'number', min, integer: true }) as const;
export const bool = () => ({ kind: 'boolean' }) as const;
export const oneOf = <const V extends readonly string[]>(values: V) => ({ kind: 'enum', values }) as const;
export const nullable = <S extends Spec>(inner: S) => ({ kind: 'nullable', inner }) as const;
export const arr = <S extends Spec>(items: S, minItems = 0) => ({ kind: 'array', items, minItems }) as const;
type ObjectSpec<F, K> = { kind: 'object'; fields: F; optionalKeys: readonly K[] };
export function obj<F extends Record<string, Spec>>(fields: F): ObjectSpec<F, never>;
export function obj<F extends Record<string, Spec>, K extends keyof F & string>(
  fields: F, optionalKeys: readonly K[],
): ObjectSpec<F, K>;
export function obj(fields: Record<string, Spec>, optionalKeys: readonly string[] = []) {
  return { kind: 'object', fields, optionalKeys } as const;
}
/** Every key of `keys` must be present. */
export const recordOf = <const K extends readonly string[], S extends Spec>(keys: K, value: S) =>
  ({ kind: 'record', keys, value, partial: false }) as const;
/** Any subset of `keys`. */
export const partialRecordOf = <const K extends readonly string[], S extends Spec>(keys: K, value: S) =>
  ({ kind: 'record', keys, value, partial: true }) as const;
export const bytes = () => ({ kind: 'bytes' }) as const;

/** A value that does not match its spec. `path` points at the first bad field; `raw` keeps the input. */
export class DomainValidationError extends Error {
  constructor(readonly path: string, message: string, readonly raw: unknown) {
    super(`${path}: ${message}`);
    this.name = 'DomainValidationError';
  }
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && !(v instanceof Uint8Array);

function check(spec: Spec, v: unknown, path: string, raw: unknown): unknown {
  const fail = (message: string): never => {
    throw new DomainValidationError(path, message, raw);
  };
  switch (spec.kind) {
    case 'string':
      if (typeof v !== 'string') return fail('expected string');
      if (spec.minLength && v.length < spec.minLength) return fail(`expected at least ${spec.minLength} characters`);
      if (spec.maxLength !== undefined && [...v].length > spec.maxLength) return fail(`expected at most ${spec.maxLength} characters`);
      if (spec.pattern && !new RegExp(spec.pattern).test(v)) return fail(`does not match ${spec.pattern}`);
      return v;
    case 'number':
      if (typeof v !== 'number' || !Number.isFinite(v)) return fail('expected number');
      if (spec.integer && !Number.isInteger(v)) return fail('expected integer');
      if (spec.min !== undefined && v < spec.min) return fail(`expected >= ${spec.min}`);
      return v;
    case 'boolean':
      return typeof v === 'boolean' ? v : fail('expected boolean');
    case 'enum':
      return spec.values.includes(v as string) ? v : fail(`expected ${spec.values.join(' | ')}`);
    case 'nullable':
      return v === null ? null : check(spec.inner, v, path, raw);
    case 'array': {
      if (!Array.isArray(v)) return fail('expected array');
      if (spec.minItems && v.length < spec.minItems) return fail(`expected at least ${spec.minItems} items`);
      return v.map((item, i) => check(spec.items, item, `${path}[${i}]`, raw));
    }
    case 'object': {
      if (!isPlainObject(v)) return fail('expected object');
      // Strict on purpose: a field outside the spec (e.g. a raw note) must not cross the boundary.
      const extra = Object.keys(v).filter((k) => !(k in spec.fields));
      if (extra.length) return fail(`unexpected field ${extra[0]}`);
      const out: Record<string, unknown> = {};
      for (const [k, s] of Object.entries(spec.fields)) {
        if (!(k in v)) {
          if (spec.optionalKeys.includes(k)) continue;
          throw new DomainValidationError(`${path}.${k}`, 'missing field', raw);
        }
        out[k] = check(s, v[k], `${path}.${k}`, raw);
      }
      return out;
    }
    case 'record': {
      if (!isPlainObject(v)) return fail('expected object');
      const extra = Object.keys(v).filter((k) => !spec.keys.includes(k));
      if (extra.length) return fail(`unexpected key ${extra[0]}`);
      const out: Record<string, unknown> = {};
      for (const k of spec.keys) {
        if (!(k in v)) {
          if (spec.partial) continue;
          throw new DomainValidationError(`${path}.${k}`, 'missing key', raw);
        }
        out[k] = check(spec.value, v[k], `${path}.${k}`, raw);
      }
      return out;
    }
    case 'bytes':
      return v instanceof Uint8Array ? v : fail('expected bytes');
  }
}

/** Validates `x` against `spec` and returns a fresh copy; throws {@link DomainValidationError}. */
export function parse<S extends Spec>(spec: S, x: unknown, path = '$'): Infer<S> {
  return check(spec, x, path, x) as Infer<S>;
}

type JsonSchema = Record<string, unknown>;

/** JSON Schema (draft 2020-12) of a spec. Bytes travel as base64 strings in JSON. */
export function toJsonSchema(spec: Spec): JsonSchema {
  switch (spec.kind) {
    case 'string':
      return {
        type: 'string',
        ...(spec.minLength ? { minLength: spec.minLength } : {}),
        ...(spec.maxLength !== undefined ? { maxLength: spec.maxLength } : {}),
        ...(spec.pattern ? { pattern: spec.pattern } : {}),
        ...(spec.format ? { format: spec.format } : {}),
      };
    case 'number':
      return { type: spec.integer ? 'integer' : 'number', ...(spec.min !== undefined ? { minimum: spec.min } : {}) };
    case 'boolean':
      return { type: 'boolean' };
    case 'enum':
      return { enum: [...spec.values] };
    case 'nullable':
      return { anyOf: [toJsonSchema(spec.inner), { type: 'null' }] };
    case 'array':
      return { type: 'array', items: toJsonSchema(spec.items), ...(spec.minItems ? { minItems: spec.minItems } : {}) };
    case 'object':
      return {
        type: 'object',
        properties: Object.fromEntries(Object.entries(spec.fields).map(([k, s]) => [k, toJsonSchema(s)])),
        required: Object.keys(spec.fields).filter((k) => !spec.optionalKeys.includes(k)),
        additionalProperties: false,
      };
    case 'record':
      return {
        type: 'object',
        properties: Object.fromEntries(spec.keys.map((k) => [k, toJsonSchema(spec.value)])),
        ...(spec.partial ? {} : { required: [...spec.keys] }),
        additionalProperties: false,
      };
    case 'bytes':
      return { type: 'string', contentEncoding: 'base64' };
  }
}
