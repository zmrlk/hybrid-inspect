import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RECORD_SPECS, toJsonSchema } from '../../../src/domain';

// `npm run contracts:schemas` rewrites the files; otherwise they must match the specs exactly.
const UPDATE = process.env.UPDATE_SCHEMAS === '1';

describe('contracts/schemas', () => {
  it.each(Object.keys(RECORD_SPECS))('%s.schema.json matches its spec', (name) => {
    const schema = {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      $id: `urn:redactbay:contracts:${name}`,
      title: name,
      ...toJsonSchema(RECORD_SPECS[name as keyof typeof RECORD_SPECS]),
    };
    const path = `contracts/schemas/${name}.schema.json`;
    const text = `${JSON.stringify(schema, null, 2)}\n`;
    if (UPDATE) writeFileSync(path, text);
    expect(readFileSync(path, 'utf8')).toBe(text);
  });
});
