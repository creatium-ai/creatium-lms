// The mock API does not delete a draft that was published since it was seen, as the real one.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { URLSearchParams } from 'node:url';
import { publishedUnseen } from '../../mock-api/delete-seen.ts';

const answer = (published, query) =>
  publishedUnseen({ published }, new URLSearchParams(query))?.body.error;

test('a draft that is published by now stays', () => {
  const error = answer(true, 'wasPublished=false');
  assert.equal(error.code, 'conflict');
  assert.deepEqual(
    error.details.map(({ path }) => path),
    ['wasPublished'],
  );
});

test('it goes when that was seen, for a draft, and for a caller that says nothing', () => {
  assert.equal(answer(true, 'wasPublished=true'), undefined);
  assert.equal(answer(false, 'wasPublished=false'), undefined);
  assert.equal(answer(false, 'wasPublished=true'), undefined);
  assert.equal(answer(true, ''), undefined);
});
