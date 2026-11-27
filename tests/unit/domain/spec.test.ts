import { describe, expect, it } from 'vitest';
import {
  DomainValidationError, arr, bytes, id, isoDate, nullable, obj, oneOf, parse, partialRecordOf, recordOf, str, toJsonSchema,
} from '../../../src/domain/spec';

const Thing = obj({
  id: id(), name: str(1), at: isoDate(), kind: oneOf(['a', 'b'] as const), note: nullable(str()),
  tags: arr(str(1)), counts: partialRecordOf(['x', 'y'] as const, str()), all: recordOf(['p', 'q'] as const, str()),
});
const valid = { id: 'thing_1', name: 'n', at: '2026-11-28T09:15:00Z', kind: 'a', note: null, tags: ['t'], counts: { x: '1' }, all: { p: '1', q: '2' } };

function error(fn: () => unknown): DomainValidationError {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(DomainValidationError);
    return e as DomainValidationError;
  }
  throw new Error('expected DomainValidationError');
}

describe('parse', () => {
  it('accepts a valid value and returns a copy', () => {
    const out = parse(Thing, valid);
    expect(out).toEqual(valid);
    expect(out).not.toBe(valid);
  });

  it('rejects a missing field with its path', () => {
    const { name: _name, ...rest } = valid;
    expect(error(() => parse(Thing, rest)).path).toBe('$.name');
  });

  it('rejects a wrong enum value', () => {
    expect(error(() => parse(Thing, { ...valid, kind: 'c' })).path).toBe('$.kind');
  });

  it('rejects an unexpected field, so device-only data cannot slip through', () => {
    expect(error(() => parse(Thing, { ...valid, rawNote: 'secret' })).message).toContain('unexpected field rawNote');
  });

  it('rejects a timestamp that is not ISO 8601 UTC', () => {
    expect(error(() => parse(Thing, { ...valid, at: '2026-11-28 09:15' })).path).toBe('$.at');
  });

  it('requires every key of a record but any subset of a partial record', () => {
    expect(error(() => parse(Thing, { ...valid, all: { p: '1' } })).path).toBe('$.all.q');
    expect(parse(Thing, { ...valid, counts: {} }).counts).toEqual({});
    expect(error(() => parse(Thing, { ...valid, counts: { z: '1' } })).message).toContain('unexpected key z');
  });

  it('checks bytes and keeps the raw input on errors', () => {
    const B = obj({ data: bytes() });
    expect(parse(B, { data: new Uint8Array([1]) }).data).toEqual(new Uint8Array([1]));
    const raw = { data: 'AQ==' };
    expect(error(() => parse(B, raw)).raw).toBe(raw);
  });
});

describe('toJsonSchema', () => {
  it('produces a closed object schema with every field required', () => {
    const schema = toJsonSchema(Thing) as { required: string[]; additionalProperties: boolean; properties: Record<string, unknown> };
    expect(schema.additionalProperties).toBe(false);
    expect(schema.required).toEqual(Object.keys(valid));
    expect(schema.properties.note).toEqual({ anyOf: [{ type: 'string' }, { type: 'null' }] });
    expect(schema.properties.kind).toEqual({ enum: ['a', 'b'] });
  });
});
