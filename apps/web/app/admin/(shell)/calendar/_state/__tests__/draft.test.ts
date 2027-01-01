import type { CalendarEvent } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { WRONG } from '../../_copy';
import { checkDraft } from '../check';
import { changed, draftOf, emptyDraft, type EventDraft } from '../draft';

const ID = '11111111-1111-4111-8111-111111111111';
const BERLIN = 'Europe/Berlin';
const EVENT: CalendarEvent = {
  ...{ id: ID, title: 'Town hall', allDay: false, revision: 3, timeZone: BERLIN },
  ...{ startsAt: '2027-05-04T08:00:00.000Z', endsAt: '2027-05-04T09:00:00.000Z' },
  ...{ place: 'Hall A', link: null, note: null, audience: { kind: 'everyone' } },
};
const DRAFT = draftOf(EVENT);
const errorsOf = (change: Partial<EventDraft>) => {
  const checked = checkDraft({ ...DRAFT, ...change });
  return checked.ok ? {} : checked.errors;
};

describe('an event in the form', () => {
  it('goes back as it came', () => {
    const { id: _id, revision: _revision, ...rest } = EVENT;
    expect(DRAFT.starts).toBe('2027-05-04T10:00');
    expect(checkDraft(DRAFT)).toEqual({ ok: true, value: rest });
  });

  it('goes back as it came for whole days and chosen groups too', () => {
    const days = { startsAt: '2027-05-04T00:00:00.000Z', endsAt: '2027-05-06T00:00:00.000Z' };
    const draft = draftOf({
      ...{ ...EVENT, ...days, allDay: true },
      audience: { kind: 'chosen', groups: [{ id: ID, name: 'Drivers' }], units: [] },
    });
    expect([draft.first, draft.last]).toEqual(['2027-05-04', '2027-05-05']);
    const checked = checkDraft(draft);
    expect(checked.ok && checked.value).toMatchObject({
      ...days,
      audience: { kind: 'chosen', groupIds: [ID], unitIds: [] },
    });
  });

  it('starts with a course for someone who plans for courses alone', () => {
    expect(emptyDraft('UTC', true).who).toBe('everyone');
    expect(emptyDraft('UTC', false).who).toBe('course');
  });

  it('brings an end along with the first start, and keeps one that is there', () => {
    const started = changed(emptyDraft('UTC', true), { starts: '2027-05-04T10:00' });
    expect(started.ends).toBe('2027-05-04T11:00');
    expect(changed(started, { starts: '2027-05-04T08:00' }).ends).toBe('2027-05-04T11:00');
    expect(changed(started, { allDay: true })).toMatchObject({
      first: '2027-05-04',
      last: '2027-05-04',
    });
  });
});

describe('what is wrong', () => {
  it('is said of everything at once', () => {
    const checked = checkDraft(emptyDraft('UTC', false));
    expect(checked).toEqual({
      ok: false,
      errors: { title: WRONG.title, starts: WRONG.starts, course: WRONG.course },
    });
  });

  it.each<[string, Partial<EventDraft>, object]>([
    ['an end before the start', { ends: '2027-05-04T09:00' }, { ends: WRONG.ends }],
    ['a time the clocks skip', { starts: '2027-03-28T02:30' }, { starts: WRONG.skipped }],
    ['more than a year', { ends: '2029-05-04T09:00' }, { ends: WRONG.long }],
    [
      'a last day before the first',
      { allDay: true, first: '2027-05-04', last: '2027-05-03' },
      { last: WRONG.ends },
    ],
    ['a link that is not https', { link: 'http://example.test' }, { link: WRONG.link }],
    ['no group', { who: 'chosen' }, { chosen: WRONG.chosen }],
  ])('%s', (_name, change, errors) => {
    expect(errorsOf(change)).toEqual(errors);
  });
});
