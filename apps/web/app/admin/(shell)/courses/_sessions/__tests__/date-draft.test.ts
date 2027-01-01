import { describe, expect, it } from 'vitest';
import { DATE_ERRORS as E } from '../copy';
import { changedDate, checkDate, draftOfDate, emptyDate } from '../date-draft';
import { laterBy, localOf, momentOf, zoneOptions } from '../zones';

const NOW = Date.parse('2027-01-10T00:00:00Z');
const DRAFT = {
  ...emptyDate('Europe/Berlin'),
  starts: '2027-05-04T10:00',
  ends: '2027-05-04T12:00',
  place: ' Room 4 ',
};
const errorsOf = (change: object) => {
  const checked = checkDate({ ...DRAFT, ...change }, NOW);
  return checked.ok ? {} : checked.errors;
};

describe('the clocks of a zone', () => {
  it('show a moment, and give it back', () => {
    expect(momentOf('2027-05-04T10:00', 'Europe/Berlin')).toBe('2027-05-04T08:00:00.000Z');
    expect(momentOf('2027-12-04T10:00', 'Europe/Berlin')).toBe('2027-12-04T09:00:00.000Z');
    expect(momentOf('2027-05-04T10:00', 'Asia/Kolkata')).toBe('2027-05-04T04:30:00.000Z');
    expect(localOf('2027-05-04T04:30:00Z', 'Asia/Kolkata')).toBe('2027-05-04T10:00');
    expect(localOf('2027-05-04T00:00:00Z', 'UTC')).toBe('2027-05-04T00:00');
  });

  it('never show the hour that is left out, and show one twice', () => {
    expect(momentOf('2027-03-28T02:30', 'Europe/Berlin')).toBeNull();
    expect(momentOf('2027-10-31T02:30', 'Europe/Berlin')).toBe('2027-10-31T00:30:00.000Z');
  });

  it('give nothing for what is no time', () => {
    expect([momentOf('', 'UTC'), momentOf('2027-02-31', 'UTC'), laterBy('', 60)]).toEqual([
      null,
      null,
      '',
    ]);
  });

  it('can be those of any zone, each once', () => {
    const values = zoneOptions('Asia/Calcutta', 'UTC').map(({ value }) => value);
    expect(values).toContain('Europe/Berlin');
    expect(new Set(values).size).toBe(values.length);
  });
});

describe('a date as an author types it', () => {
  it('is sent in UTC with the name of its zone', () => {
    expect(checkDate({ ...DRAFT, places: '8' }, NOW)).toEqual({
      ok: true,
      date: {
        startsAt: '2027-05-04T08:00:00.000Z',
        endsAt: '2027-05-04T10:00:00.000Z',
        timeZone: 'Europe/Berlin',
        place: 'Room 4',
        link: null,
        places: 8,
        leader: null,
      },
    });
  });

  it('ends an hour later until an end is chosen', () => {
    const now = changedDate(emptyDate('UTC'), { starts: '2027-05-04T23:30' });
    expect(now.ends).toBe('2027-05-05T00:30');
    expect(changedDate(now, { starts: '2027-05-06T10:00' }).ends).toBe('2027-05-05T00:30');
  });

  it.each([
    [{ starts: '2027-01-09T10:00' }, { starts: E.starts }],
    [{ starts: '' }, { starts: E.starts }],
    [{ ends: '2027-05-04T10:00' }, { ends: E.ends }],
    [{ ends: '2027-06-04T10:00' }, { ends: E.ends }],
    [{ place: ' ' }, { place: E.place }],
    [{ link: 'http://meet.example.test' }, { link: E.link }],
    [{ places: '0' }, { places: E.places }],
    [{ places: '2.5' }, { places: E.places }],
  ])('is refused for %j', (change, errors) => {
    expect(errorsOf(change)).toEqual(errors);
  });

  it('needs no place with a link', () => {
    expect(errorsOf({ place: '', link: 'https://meet.example.test/plan' })).toEqual({});
  });

  it('needs no link in the meeting room, and leaves it only when that is said', () => {
    const sent = (change: object) => {
      const checked = checkDate({ ...DRAFT, place: '', ...change }, NOW);
      return checked.ok ? checked.date : checked.errors;
    };
    // What was typed before the room was chosen is not sent.
    expect(sent({ meetingRoom: true, link: 'http://' })).toMatchObject({
      link: null,
      meetingRoom: true,
    });
    expect(sent({ meetingRoom: false })).toEqual({ place: E.place });
    expect(sent({ meetingRoom: false, place: 'Room 4' })).toMatchObject({ meetingRoom: false });
    expect(JSON.stringify(sent({ place: 'Room 4' }))).not.toContain('meetingRoom');
  });

  it('is the same again when nothing changed', () => {
    const date = {
      id: '6e6e6e6e-0000-4000-8000-000000000001',
      startsAt: '2027-05-04T08:00:00.000Z',
      endsAt: '2027-05-04T10:00:00.000Z',
      timeZone: 'America/New_York',
      place: 'Room 4',
      link: null,
      places: null,
      leader: 'Robin Vale',
    };
    const shown = { ...date, canceled: false, revision: 0, going: 0, waiting: 0 };
    const { id: _, ...sent } = date;
    expect(checkDate(draftOfDate(shown), NOW)).toEqual({ ok: true, date: sent });
  });
});
