import { expect, it } from 'vitest';
import { joiningName } from '../name.js';

const PERSON = { displayName: null, takesName: true, email: 'asha.rao@example.com' };

it.each([
  ['Asha Rao', 'Asha', 'Rao'],
  ['Asha', 'Asha', '-'],
  ['  Asha   van der  Rao ', 'Asha', 'van der Rao'],
  ["Zoë O'Brien-Smith", 'Zoë', "O'Brien-Smith"],
  ['Asha "Ash" Rao; <b>', 'Asha', 'Ash Rao b'],
])('gives the sign-in server both parts of "%s"', (typed, firstName, lastName) => {
  expect(joiningName(PERSON, typed)).toEqual({
    displayName: typed,
    account: { firstName, lastName },
  });
});

it('makes one from the address when none was typed, or none of it can be used there', () => {
  const made = joiningName(PERSON, undefined);
  expect(made.displayName).toMatch(/asha/i);
  expect(made.account.firstName).toMatch(/asha/i);
  expect(joiningName(PERSON, '!!!')).toEqual({ displayName: '!!!', account: made.account });
});

it('goes by the name the LMS has, whatever was typed', () => {
  expect(joiningName({ ...PERSON, displayName: 'Bo Li' }, 'Asha').displayName).toBe('Bo Li');
  expect(joiningName({ ...PERSON, takesName: false }, 'Mallory').displayName).not.toBe('Mallory');
});
