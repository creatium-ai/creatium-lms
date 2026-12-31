// The mock must refuse a change of a tool made from older lines as the real API does.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { movedFields } from '../../mock-api/lti-tool-seen.ts';

const TOOL = {
  allowedFields: ['name', 'email'],
  redirectUris: ['a', 'b'],
  custom: { level: 'two' },
};
const paths = (asked, was) => movedFields(TOOL, asked, was).map(({ path }) => path);
const OLD = { allowedFields: [], redirectUris: ['a'], custom: { level: 'one' } };
const MINE = { allowedFields: ['roles'], redirectUris: ['c'], custom: {} };

test('names each field that is neither what was seen nor what is asked for', () => {
  assert.deepEqual(paths(MINE, OLD), ['allowedFields', 'redirectUris', 'custom']);
});

test('is no conflict when it is so already, when nothing was seen, or for another order', () => {
  assert.deepEqual(paths(TOOL, OLD), []);
  assert.deepEqual(paths(MINE, undefined), []);
  assert.deepEqual(paths(MINE, {}), []);
  assert.deepEqual(paths(MINE, { redirectUris: ['b', 'a'] }), []);
});
