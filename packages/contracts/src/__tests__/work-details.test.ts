import { describe, expect, it } from 'vitest';
import { isReservedOwnFieldName } from '../own-fields.js';
import { PersonChangesBody } from '../people.js';

const ID = '5f0c8a52-7c1e-4e0b-9f1d-3a2b4c5d6e7f';
const takes = (body: object) => PersonChangesBody.safeParse(body).success;

describe('the direct manager and the start date in a change of a person', () => {
  it('can each be given, taken away or left out', () => {
    const body = { directManagerId: ID, startDate: null, was: { startDate: '2026-12-28' } };
    expect(PersonChangesBody.parse(body)).toEqual(body);
    expect(takes({ directManagerId: null })).toBe(true);
    expect(PersonChangesBody.parse({ displayName: 'Ada' })).toEqual({ displayName: 'Ada' });
  });

  it('are a person and a real day of a year that makes sense', () => {
    expect(takes({ directManagerId: 'somebody' })).toBe(false);
    expect(takes({ startDate: '2026-02-30' })).toBe(false);
    expect(takes({ startDate: '0026-12-28' })).toBe(false);
  });

  it.each(['Direct manager', 'manager email', 'START DATE'])(
    'keep their heading: no new field of a company is called %s',
    (name) => expect(isReservedOwnFieldName('person', name)).toBe(true),
  );
});
