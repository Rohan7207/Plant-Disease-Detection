import { describe, expect, it } from 'vitest';
import { parsePositiveWholeNumber } from './plantCountValidation';

describe('parsePositiveWholeNumber', () => {
  it('accepts positive whole numbers and surrounding whitespace', () => {
    expect(parsePositiveWholeNumber(' 024 ')).toBe(24);
  });

  it.each(['', '0', '-2', '1.5', '4plants', '9007199254740992'])(
    'rejects invalid plant counts: %s',
    (value) => {
      expect(parsePositiveWholeNumber(value)).toBeNull();
    },
  );
});
