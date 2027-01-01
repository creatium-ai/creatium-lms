import { MAX_PEOPLE_CONDITIONS } from '@open-lms/contracts';
import { MOST_PEOPLE_CONDITIONS } from '@open-lms/db';
import { expect, it } from 'vitest';

it('a rule about people holds as much in the database as in what is sent', () => {
  expect(MOST_PEOPLE_CONDITIONS).toBe(MAX_PEOPLE_CONDITIONS);
});
