import { expect, it } from 'vitest';
import {
  CompanySignIn,
  ConfirmDomainJoinBody,
  DomainJoinBody,
  DomainJoinChanges,
  DomainJoinResponse,
} from '../index.js';

it('bounds the list and refuses changes to other companies or the server proof', () => {
  const change = { enabled: true, version: 0, domains: ['école.example'] };
  expect(DomainJoinChanges.parse(change)).toEqual(change);
  for (const patch of [
    { domains: Array(11).fill('example.org') },
    { domains: ['a'.repeat(254)] },
    { domains: [] },
    { version: -1 },
    { organisationId: crypto.randomUUID() },
    { proof: 'mine' },
  ]) {
    expect(DomainJoinChanges.safeParse({ ...change, ...patch }).success).toBe(false);
  }
  expect(DomainJoinChanges.safeParse({ ...change, enabled: false, domains: [] }).success).toBe(
    true,
  );
});

it('keeps the public request to one bounded, untagged email and no roles', () => {
  const address = { email: 'Sam@école.example' };
  expect(DomainJoinBody.safeParse(address).success).toBe(true);
  expect(DomainJoinBody.safeParse({ ...address, role: 'author' }).success).toBe(false);
  for (const email of [
    'sam+tag@example.org',
    'one@two@three',
    'no',
    'a'.repeat(250) + '@example.org',
  ]) {
    expect(DomainJoinBody.safeParse({ email }).success).toBe(false);
  }
});

it('takes ten digits as the code and nothing beside it', () => {
  const body = { id: crypto.randomUUID(), code: '0123456789' };
  expect(ConfirmDomainJoinBody.safeParse(body).success).toBe(true);
  for (const patch of [{ code: '123456' }, { code: '01234 56789' }, { email: 'a@example.org' }]) {
    expect(ConfirmDomainJoinBody.safeParse({ ...body, ...patch }).success).toBe(false);
  }
});

it('keeps settings out of company sign-in and bounds the confirmation response', () => {
  expect(CompanySignIn.shape.joinByDomain.parse(true)).toBe(true);
  const answer = { outcome: 'created', email: 'sam@example.org' };
  expect(DomainJoinResponse.parse({ ...answer, domains: ['example.org'] })).toEqual(answer);
  expect(DomainJoinResponse.safeParse({ ...answer, signInPass: 'x'.repeat(256) }).success).toBe(
    false,
  );
});
