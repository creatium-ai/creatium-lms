import { AuditEventsQuery } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { COURSE_ID } from '../../../../../../../test/courses';
import { ACTION_GROUPS } from '../../_copy/actions';
import {
  AUDIT_PATH,
  auditHref,
  clearHref,
  exportHref,
  hasFilters,
  NO_FILTERS,
  parseAuditState,
  toApiQuery,
  withFilters,
  type AuditState,
} from '../address';

const ID = '11111111-1111-4111-8111-111111111101';
const FROM = '2026-12-01T00:00:00.000Z';
const TO = '2026-12-02T00:00:00.000Z';
const state = (changes: Partial<AuditState> = {}): AuditState => ({ ...NO_FILTERS, ...changes });
const FULL = state({
  group: 'roles',
  action: 'role.given',
  who: ID,
  about: ID,
  from: FROM,
  to: TO,
  after: 'c1',
  page: 2,
  size: 25,
});
const asked = (from: AuditState) => {
  const params = new URLSearchParams(toApiQuery(from));
  return Object.fromEntries([...params.keys()].map((key) => [key, params.getAll(key)]));
};

describe('the address of the log', () => {
  it('shows everything when nothing is asked', () => {
    expect(parseAuditState({})).toEqual(NO_FILTERS);
    expect(auditHref(NO_FILTERS)).toBe(AUDIT_PATH);
  });

  it('reads back what it wrote', () => {
    const params = Object.fromEntries(new URL(auditHref(FULL), 'http://page').searchParams);
    expect(parseAuditState(params)).toEqual(FULL);
  });

  it.each([
    { group: 'nothing' },
    { action: 'role.given' },
    { who: 'maria' },
    { course: 'invalid' },
    { about: 'directory' },
    { from: 'yesterday' },
    { after: '' },
    { from: TO, to: FROM },
    { size: '30' },
    { page: '2' },
  ])('drops what the API would refuse: %j', (params) => {
    expect(parseAuditState(params)).toEqual(NO_FILTERS);
  });

  it('starts at the first page after a filter, and knows when one is set', () => {
    expect(withFilters(FULL, { group: null, action: null })).toEqual({
      ...FULL,
      group: null,
      action: null,
      after: null,
      page: null,
    });
    expect(hasFilters(state({ after: 'c1', page: 2, size: 100 }))).toBe(false);
    expect(hasFilters(state({ who: 'directory' }))).toBe(true);
  });
});

describe('the way out of the filters', () => {
  it('keeps how many records go on a page', () => {
    expect(clearHref(FULL)).toBe(`${AUDIT_PATH}?size=25`);
    expect(clearHref(NO_FILTERS)).toBe(AUDIT_PATH);
  });
});

describe('what the API is asked', () => {
  it('keeps one course as the subject across pages, filters and export', () => {
    const first = parseAuditState({ course: COURSE_ID, about: ID, who: ID });
    expect(first.about).toBeNull();
    const next = { ...first, after: 'c2', page: 2 };
    expect(asked(next)).toMatchObject({
      subjectType: ['course'],
      subjectId: [COURSE_ID],
      actorId: [ID],
      cursor: ['c2'],
    });
    const query = `who=${ID}&course=${COURSE_ID}`;
    expect(auditHref(next)).toBe(`${AUDIT_PATH}?${query}&after=c2&page=2`);
    expect(exportHref(next)).toBe(`${AUDIT_PATH}/export?${query}`);
    expect(withFilters(next, { group: 'courses' })).toMatchObject({
      course: COURSE_ID,
      after: null,
    });
    expect(clearHref(next)).toBe(AUDIT_PATH);
  });

  it('sends every filter in the shape the contract takes', () => {
    const query = asked(FULL);
    expect(query).toEqual({
      actorId: [ID],
      subjectType: ['person'],
      subjectId: [ID],
      action: ['role.given'],
      from: [FROM],
      to: [TO],
      cursor: ['c1'],
      limit: ['25'],
      total: ['true'],
    });
    const flat = Object.entries(query).map(([key, all]) => [key, key === 'action' ? all : all[0]]);
    expect(AuditEventsQuery.safeParse(Object.fromEntries(flat)).success).toBe(true);
  });

  it('asks for one action alone, in the list and in the file', () => {
    const params = { group: 'enrolment', action: 'enrolment.removed' };
    const one = parseAuditState(params);
    expect(asked(one).action).toEqual(['enrolment.removed']);
    expect(exportHref(one)).toBe(`${AUDIT_PATH}/export?group=enrolment&action=enrolment.removed`);
    const group = parseAuditState({ ...params, action: undefined });
    expect(asked(group).action).toEqual([...ACTION_GROUPS.enrolment]);
  });

  it('drops an action that is not one of the group beside it', () => {
    const state = parseAuditState({ group: 'courses', action: 'enrolment.removed' });
    expect(state).toMatchObject({ group: 'courses', action: null });
  });

  it('asks for the directory sync by what it is, not by one connection', () => {
    expect(asked(state({ who: 'directory' }))).toEqual({
      actorType: ['scim_token'],
      limit: ['50'],
      total: ['true'],
    });
  });
});
