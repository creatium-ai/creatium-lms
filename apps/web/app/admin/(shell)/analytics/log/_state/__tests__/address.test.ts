import { describe, expect, it } from 'vitest';
import { COURSE_ID } from '../../../../../../../test/courses';
import { PERSON_ID } from '../../../../../../../test/people';
import { clearHref, hasFilters, logHref, NO_FILTERS, parseLogState, toLogQuery } from '../address';

const FROM = '2026-12-01T00:00:00.000Z';
const TO = '2026-12-02T00:00:00.000Z';
const PATH = '/admin/analytics/log';
const FULL = {
  ...NO_FILTERS,
  person: PERSON_ID,
  course: COURSE_ID,
  kind: 'started',
  from: FROM,
  to: TO,
  after: 'c1',
} as const;
const paramsOf = (href: string) =>
  Object.fromEntries(new URL(href, 'http://page').searchParams.entries());

describe('the address of the learning log', () => {
  it('keeps every filter', () => {
    expect(parseLogState(paramsOf(logHref(FULL)))).toEqual(FULL);
    expect(logHref(NO_FILTERS)).toBe(PATH);
  });

  it('drops what the API would refuse', () => {
    const asked = { person: 'ada', course: '1', kind: 'answered', from: 'x', after: '' };
    expect(parseLogState(asked)).toEqual(NO_FILTERS);
    expect(parseLogState({ from: TO, to: FROM })).toEqual(NO_FILTERS);
  });

  it('asks the API for the same', () => {
    expect(Object.fromEntries(new URLSearchParams(toLogQuery(FULL)))).toEqual({
      personId: PERSON_ID,
      courseId: COURSE_ID,
      kind: 'started',
      from: FROM,
      to: TO,
      cursor: 'c1',
      limit: String(NO_FILTERS.size),
    });
  });

  it('can be cleared only when something is filtered', () => {
    expect(hasFilters({ ...NO_FILTERS, after: 'c1' })).toBe(false);
    expect(hasFilters({ ...NO_FILTERS, kind: 'started' })).toBe(true);
    expect(clearHref(FULL)).toBe(PATH);
  });
});
