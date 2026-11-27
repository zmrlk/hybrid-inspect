import { describe, expect, it } from 'vitest';
import { HIDDEN, redactDescription } from '../../../src/lib/privacy/description';

describe('redactDescription', () => {
  it.each([
    ['+1 555 0100', HIDDEN],
    ['Alex Sample', HIDDEN],
    ['12 Example Street', HIDDEN],
    ['Badge of Jordan Example with +1 555 0199', `Badge of ${HIDDEN} with ${HIDDEN}`],
    ['Contact tech.one@example.com today', `Contact ${HIDDEN} today`],
  ])('hides copied values in %j', (input, expected) => {
    expect(redactDescription(input)).toBe(expected);
  });

  it.each(['Employee ID card with name and phone number', 'badge', 'Handwritten note with a phone number'])(
    'keeps a description that only names the kind of item: %j',
    (input) => {
      expect(redactDescription(input)).toBe(input);
    },
  );
});
