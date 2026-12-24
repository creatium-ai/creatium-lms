import { describe, expect, it } from 'vitest';
import { LaunchResultBody } from '../launch-result.js';

const accepts = (body: unknown) => LaunchResultBody.safeParse(body).success;

describe('LaunchResultBody', () => {
  it.each([{}, { score: 0 }, { score: 0.82 }, { score: 1 }])('takes %o', (body) => {
    expect(accepts(body)).toBe(true);
  });

  it.each([{ score: 82 }, { score: -0.1 }, { score: '1' }, { score: null }, { userId: 'x' }])(
    'refuses %o',
    (body) => {
      expect(accepts(body)).toBe(false);
    },
  );
});
