// @vitest-environment node
import { expect, it } from 'vitest';
import type { ApiFailure } from '../admin-call';
import { mayBeDone } from '../may-be-done';

it.each<ApiFailure>([
  { kind: 'unavailable', reason: 'network' },
  { kind: 'unreadable', requestId: null },
])('$kind: the change may have been made', (failure) => {
  expect(mayBeDone(failure)).toBe(true);
});

it.each<ApiFailure>([
  { kind: 'signed_out' },
  { kind: 'account', state: 'company_changed' },
  { kind: 'forbidden' },
  { kind: 'not_found' },
  { kind: 'conflict' },
  { kind: 'invalid', paths: ['body.name'] },
  { kind: 'too_broad' },
  // It could not check who is asking, so it did nothing.
  { kind: 'unavailable', reason: 'auth' },
  { kind: 'error', requestId: null },
])('$kind: the API said no, so nothing was changed', (failure) => {
  expect(mayBeDone(failure)).toBe(false);
});
