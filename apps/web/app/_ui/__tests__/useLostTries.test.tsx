import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { useLostTries } from '../useLostTries';

afterEach(cleanup);
const tries = () => renderHook(() => useLostTries()).result.current;

it.each(['unreachable', 'failed'])('knows a name again after a try that ended as %s', (how) => {
  const { hear, mayBeMine } = tries();
  hear('Nurses', how);
  expect(mayBeMine(' nurses ')).toBe(true);
  expect(mayBeMine('Doctors')).toBe(false);
});

it('leaves out a name that was refused with a reason', () => {
  const { hear, mayBeMine } = tries();
  hear('Nurses', 'name_taken');
  expect(mayBeMine('Nurses')).toBe(false);
});
