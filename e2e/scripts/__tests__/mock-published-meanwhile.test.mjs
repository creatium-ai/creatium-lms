// A change to a course that its page took for a draft, in the mock API as in the real one.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { goesLiveUnseen } from '../../mock-api/published-meanwhile.ts';

const course = (published) => ({ title: 'Safety', objectives: ['Ask'], published });
const renamed = (published) => ({ ...course(published), title: 'Mine' });

test('is refused once the course is live, and only when it changes something', () => {
  assert.equal(goesLiveUnseen(course(true), renamed(true), false), true);
  const again = { ...course(true), updatedAt: '2027-01-01T00:00:00.000Z' };
  assert.equal(goesLiveUnseen(course(true), again, false), false);
});

test('goes in when the page knew, for a draft, and for a caller that says nothing', () => {
  assert.equal(goesLiveUnseen(course(true), renamed(true), true), false);
  assert.equal(goesLiveUnseen(course(false), renamed(false), false), false);
  assert.equal(goesLiveUnseen(course(true), renamed(true), undefined), false);
});
