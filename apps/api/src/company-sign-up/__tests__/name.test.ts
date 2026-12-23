import { expect, it } from 'vitest';
import { nameFrom } from '../name.js';

it.each([
  ['asha.rao@example.org', 'Asha Rao', { firstName: 'Asha', lastName: 'Rao' }],
  ['maria_del-mar@example.org', 'Maria Del Mar', { firstName: 'Maria', lastName: 'Del Mar' }],
  ['sam+lms@example.org', 'Sam', { firstName: 'Sam', lastName: '-' }],
  ['ops2@example.org', 'Ops', { firstName: 'Ops', lastName: '-' }],
  ['42@example.org', 'Admin', { firstName: 'Admin', lastName: '-' }],
])('names the first admin of %s', (email, displayName, account) => {
  expect(nameFrom(email)).toEqual({ displayName, account });
});
