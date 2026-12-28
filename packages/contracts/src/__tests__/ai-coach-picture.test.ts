import { describe, expect, it } from 'vitest';
import { CoachPictureSeen } from '../index.js';

const VERSION = 'ab3f8f0e-5a55-4a1e-9f0c-1f1f8a4f0b11';

describe('the picture of the coach that a page showed', () => {
  it.each([
    [{}, {}],
    [{ seenPicture: 'none' }, { seenPicture: 'none' }],
    [{ seenPicture: VERSION }, { seenPicture: VERSION }],
    [{ seenPicture: VERSION.toUpperCase() }, { seenPicture: VERSION }],
  ])('is read from %j', (query, seen) => {
    expect(CoachPictureSeen.parse(query)).toEqual(seen);
  });

  it.each([{ seenPicture: '' }, { seenPicture: '1' }, { seen: VERSION }])(
    'is refused in %j, so that a slip is not taken for having seen nothing',
    (query) => {
      expect(CoachPictureSeen.safeParse(query).success).toBe(false);
    },
  );
});
