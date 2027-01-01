import { expect, it } from 'vitest';
import { toHandInLearner } from '../hand-in-shapes.js';

const someone = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'ada@example.test' };

it('says the address of a learner only where there is no name', () => {
  expect(toHandInLearner({ ...someone, name: 'Ada' })).toMatchObject({ name: 'Ada', email: null });
  expect(toHandInLearner({ ...someone, name: null })).toMatchObject({
    name: null,
    email: someone.email,
  });
});
