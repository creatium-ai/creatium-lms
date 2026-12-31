import { expect, it } from 'vitest';
import { ImportCheckQuery, ImportQuery, ImportResponse } from '../people-import.js';

it('treats explicit false as leaving existing people alone and stopping on bad rows', () => {
  const query = { updateExisting: 'false', skipRefused: 'false' };
  expect(ImportCheckQuery.parse(query)).toEqual({ updateExisting: false });
  expect(ImportQuery.parse(query)).toEqual({ updateExisting: false, skipRefused: false });
});

it('rejects conflicting instructions about skipping refused rows', () => {
  const query = { updateExisting: 'true', skipRefused: ['false', 'true'] };
  expect(ImportQuery.safeParse(query).success).toBe(false);
});

it('rejects a review key containing non-hex characters even at the right length', () => {
  const changes = 'a'.repeat(63) + 'g';
  expect(ImportQuery.safeParse({ updateExisting: 'true', changes }).success).toBe(false);
  expect(ImportQuery.safeParse({ columns: changes }).success).toBe(false);
});

it('rejects a completed code setup listed as needing manual follow-up', () => {
  const person = {
    id: '69cc69bc-201a-48e4-aa9b-0e2daef9dd90',
    email: 'lee@example.test',
    displayName: null,
  };
  const result = (state: string) =>
    ImportResponse.safeParse({
      added: 1,
      changed: 0,
      existing: 0,
      skipped: 0,
      signInCode: {
        serverRole: 'lms-admin',
        asked: 0,
        noAccount: 0,
        more: 0,
        people: [{ ...person, state }],
      },
    });
  expect(result('unconfirmed').success).toBe(true);
  expect(result('asked').success).toBe(false);
});
