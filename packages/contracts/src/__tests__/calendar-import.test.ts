import { expect, it } from 'vitest';
import { CalendarImportCheckQuery, CalendarImportQuery } from '../index.js';

const QUERY = { timeZone: 'Europe/Berlin', seen: 'a'.repeat(64) };
const reads = (audience: string) => CalendarImportQuery.safeParse({ ...QUERY, audience });

it('reads who the events are for out of an address', () => {
  expect(reads('{"kind":"everyone"}').data?.audience).toEqual({ kind: 'everyone' });
});

it('is without an audience where nobody was asked', () => {
  expect(CalendarImportQuery.parse(QUERY)).toEqual(QUERY);
});

it.each(['', 'everyone', '{"kind":"nobody"}', '{"kind":"chosen","groupIds":[],"unitIds":[]}'])(
  'refuses %j as an audience',
  (audience) => {
    expect(reads(audience).success).toBe(false);
  },
);

it('takes only the key of a check, and a zone there is', () => {
  const audience = '{"kind":"everyone"}';
  expect(CalendarImportQuery.safeParse({ ...QUERY, audience, seen: 'all' }).success).toBe(false);
  expect(CalendarImportCheckQuery.safeParse({ timeZone: 'Mars/Base' }).success).toBe(false);
});
