import { describe, expect, it } from 'vitest';
import {
  CALENDAR_EVENT_LIMITS,
  CalendarEventsQuery,
  ChangeCalendarEventBody,
  NewCalendarEventBody,
} from '../calendar-events.js';

const ID = '5f0c8a52-7c1e-4e0b-9f1d-3a2b4c5d6e7f';
const OTHER = '6f0c8a52-7c1e-4e0b-9f1d-3a2b4c5d6e7f';
const GIVEN = {
  title: 'Town hall',
  allDay: false,
  startsAt: '2030-01-07T15:00:00Z',
  endsAt: '2030-01-07T16:00:00Z',
  timeZone: 'Europe/Berlin',
  place: null,
  link: null,
  note: null,
  audience: { kind: 'everyone' },
};
const made = (more: object) => NewCalendarEventBody.safeParse({ ...GIVEN, id: ID, ...more });
const chosen = (groupIds: string[], unitIds: string[] = []) => ({
  audience: { kind: 'chosen', groupIds, unitIds },
});
const manyIds = (count: number) =>
  Array.from({ length: count }, (_none, i) => `${ID.slice(0, -4)}${String(1000 + i)}`);

describe('an event', () => {
  it('has a time, a place, a link and a few words', () => {
    const more = { place: ' Hall A ', link: 'https://meet.example.test/a', note: ' One\nTwo ' };
    expect(made(more).data).toMatchObject({ place: 'Hall A', link: more.link, note: 'One\nTwo' });
  });

  it.each([
    ['no title', { title: ' ' }],
    ['a title on two lines', { title: 'One\nTwo' }],
    ['a title that is too long', { title: 'x'.repeat(CALENDAR_EVENT_LIMITS.title + 1) }],
    ['a place that is too long', { place: 'x'.repeat(CALENDAR_EVENT_LIMITS.place + 1) }],
    ['a note that is too long', { note: 'x'.repeat(CALENDAR_EVENT_LIMITS.note + 1) }],
    ['a link that runs code', { link: 'javascript:alert(1)' }],
    ['a link without encryption', { link: 'http://meet.example.test' }],
    ['an offset for a time zone', { timeZone: '+02:00' }],
    ['an end at its start', { endsAt: GIVEN.startsAt }],
    ['more days than a year has', { endsAt: '2031-01-09T15:00:01Z' }],
    ['a whole day from a time of the day', { allDay: true }],
    ['a field nobody knows', { color: 'red' }],
  ])('is refused with %s', (_what, more) => {
    expect(made(more).success).toBe(false);
  });

  it('lasts whole days from midnight to midnight in UTC', () => {
    const days = { startsAt: '2030-01-07T00:00:00Z', endsAt: '2030-01-09T00:00:00Z' };
    expect(made({ allDay: true, ...days }).success).toBe(true);
  });
});

describe('who an event is for', () => {
  it('is each group and team once', () => {
    expect(made(chosen([ID, ID.toUpperCase()], [OTHER])).data?.audience).toEqual({
      kind: 'chosen',
      groupIds: [ID],
      unitIds: [OTHER],
    });
  });

  it('is at least one group or team, and not too many', () => {
    const most = CALENDAR_EVENT_LIMITS.chosen;
    expect(made(chosen([])).success).toBe(false);
    expect(made(chosen(manyIds(most))).success).toBe(true);
    expect(made(chosen(manyIds(most), [OTHER])).success).toBe(false);
  });
});

it('is changed only by someone who says what they saw', () => {
  expect(ChangeCalendarEventBody.safeParse(GIVEN).success).toBe(false);
  expect(ChangeCalendarEventBody.safeParse({ ...GIVEN, revision: 0 }).success).toBe(true);
});

it('is listed while it is to come, unless the past is asked for', () => {
  expect(CalendarEventsQuery.parse({})).toEqual({ when: 'coming' });
});
