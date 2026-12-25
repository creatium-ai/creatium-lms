import { RESERVED_COMPANY_SLUGS } from '@open-lms/contracts';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { inSmallLetters } from '../small-letters';

const SITE = 'https://lms.example.org';
const leadsTo = (path: string, method = 'GET') =>
  inSmallLetters(new NextRequest(SITE + path, { method }))?.headers.get('location') ?? null;

beforeEach(() => vi.stubEnv('COMPANY_ADDRESSES', 'true'));
afterEach(() => vi.unstubAllEnvs());

it.each([
  ['/North-School', '/north-school'],
  ['/NORTH-SCHOOL', '/north-school'],
  ['/North-School/courses/7A?item=Bc', '/north-school/courses/7A?item=Bc'],
  ['/North-School?from=mail', '/north-school?from=mail'],
  // The token of an invite is only right as it was written.
  ['/North-School/invite/AbC_9', '/north-school/invite/AbC_9'],
])('%s leads to %s', (typed, address) => {
  expect(leadsTo(typed)).toBe(SITE + address);
});

it.each(['/', '/north-school', '/north-school/invite/AbC_9', '/Admin', '/README.md', '/Ab'])(
  'leaves %s as it is',
  (path) => {
    expect(leadsTo(path)).toBeNull();
  },
);

it('takes one step, so an address no company has cannot go round in circles', () => {
  const address = leadsTo('/No-Such-School/Join')!;
  expect(address).toBe(`${SITE}/no-such-school/Join`);
  expect(leadsTo(address.slice(SITE.length))).toBeNull();
});

it.each([...RESERVED_COMPANY_SLUGS])("never sends anyone to the app's own /%s", (name) => {
  expect(leadsTo(`/${name.toUpperCase()}`)).toBeNull();
  expect(leadsTo(`/${name[0]?.toUpperCase()}${name.slice(1)}/more`)).toBeNull();
});

it('leaves a form that is sent, and an install without company addresses, as they are', () => {
  expect(leadsTo('/North-School', 'POST')).toBeNull();
  vi.stubEnv('COMPANY_ADDRESSES', 'false');
  expect(leadsTo('/North-School')).toBeNull();
});
