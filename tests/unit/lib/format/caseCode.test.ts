import { expect, it } from 'vitest';
import { caseCode } from '../../../../src/lib/format/caseCode';

it.each([
  ['C-2284', 'C-2284'], ['C-2290', 'C-2290'],
  ['case_hp_0001', 'C-2284'], ['case_es_0002', 'C-2288'], ['case_ip_0003', 'C-2291'],
])('formats seeded case %s as %s', (id, code) => {
  expect(caseCode({ id })).toBe(code);
});

it('derives a stable four-digit label from the full live case ID', () => {
  const id = 'ed4a1f53-6a72-4abd-a6db-83f4118f444e';
  const code = caseCode({ id });
  expect(code).toMatch(/^C-\d{4}$/);
  expect(caseCode({ id })).toBe(code);
  expect(caseCode({ id: id.slice(0, -1) + 'd' })).not.toBe(code);
});

it('never gives a live case the code of a demo case', () => {
  const seeded = new Set(['C-2284', 'C-2288', 'C-2290', 'C-2291']);
  for (let i = 0; i < 20_000; i++) expect(seeded.has(caseCode({ id: 'case_live_' + i }))).toBe(false);
});
