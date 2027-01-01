import { describe, expect, it } from 'vitest';
import { ApiError } from '../../../errors.js';
import { PRODUCT } from '../../ics.js';
import { readCalendarFile } from '../read-file.js';

const now = new Date('2027-05-01T00:00:00Z');
const event = (...lines: string[]) => ['BEGIN:VEVENT', ...lines, 'END:VEVENT'];
const calendar = (...lines: string[]) =>
  ['BEGIN:VCALENDAR', ...lines, 'END:VCALENDAR', ''].join('\r\n');
const only = (...lines: string[]) => calendar(...event('UID:a', 'SUMMARY:Town hall', ...lines));
const read = (text: string, ownZone = 'Europe/Berlin') => readCalendarFile(text, { ownZone, now });
const starts = (text: string, ownZone?: string) =>
  read(text, ownZone).events.map(({ startsAt }) => startsAt.toISOString().slice(0, 16));
const days = (...lines: string[]) =>
  starts(only('DTSTART;VALUE=DATE:20270503', ...lines)).map((at) => at.slice(5, 10));
const leftOut = (...lines: string[]) => read(only(...lines)).leftOut.map(({ reason }) => reason);
const HOUR = 'DURATION:PT1H';

function problem(text: string): string | undefined {
  try {
    read(text);
  } catch (error) {
    return error instanceof ApiError ? error.details?.[0]?.path : String(error);
  }
  return undefined;
}

describe('a time', () => {
  it.each([
    [
      'in a zone by name',
      'DTSTART;TZID=America/New_York:20270504T100000',
      '14:00',
      'America/New_York',
    ],
    [
      'as Outlook names it',
      'DTSTART;TZID="W. Europe Standard Time":20270504T100000',
      '08:00',
      'Europe/Berlin',
    ],
    [
      'behind a maker',
      'DTSTART;TZID=/maker.test/Asia/Tokyo:20270504T100000',
      '01:00',
      'Asia/Tokyo',
    ],
    ['in UTC', 'DTSTART:20270504T100000Z', '10:00', 'Asia/Dubai'],
    ['without any', 'DTSTART:20270504T100000', '06:00', 'Asia/Dubai'],
  ])('%s is read in its own zone', (_name, line, clock, timeZone) => {
    const { events } = read(only(line, HOUR), 'Asia/Dubai');
    expect(events).toMatchObject([
      { startsAt: new Date(`2027-05-04T${clock}:00Z`), timeZone, allDay: false },
    ]);
  });

  it('without a zone is in that of the calendar, if it says one', () => {
    const text = calendar(
      'X-WR-TIMEZONE:Asia/Tokyo',
      ...event('UID:a', 'SUMMARY:A', 'DTSTART:20270504T100000', HOUR),
    );
    expect(starts(text)).toEqual(['2027-05-04T01:00']);
  });

  it('that the clocks skip is as if they had not changed yet', () => {
    const line = 'DTSTART;TZID=America/New_York:20280312T023000';
    expect(starts(only(line, HOUR))).toEqual(['2028-03-12T07:30']);
  });

  it('of a whole day without an end is that day', () => {
    expect(read(only('DTSTART;VALUE=DATE:20270504')).events).toMatchObject([
      { allDay: true, startsAt: new Date('2027-05-04'), endsAt: new Date('2027-05-05') },
    ]);
  });
});

describe('an event that repeats', () => {
  it('stays at its hour when the clocks change', () => {
    const line = 'DTSTART;TZID=Europe/Berlin:20271020T090000';
    expect(starts(only(line, HOUR, 'RRULE:FREQ=WEEKLY;COUNT=3'))).toEqual([
      ...['2027-10-20T07:00', '2027-10-27T07:00', '2027-11-03T08:00'],
    ]);
  });

  it.each([
    ['FREQ=DAILY;INTERVAL=2;COUNT=3', ['05-03', '05-05', '05-07']],
    ['FREQ=DAILY;UNTIL=20270504', ['05-03', '05-04']],
    ['FREQ=WEEKLY;BYDAY=MO,WE;COUNT=3', ['05-03', '05-05', '05-10']],
    ['FREQ=WEEKLY;INTERVAL=2;WKST=SU;BYDAY=SU,MO;COUNT=3', ['05-03', '05-16', '05-17']],
    ['FREQ=MONTHLY;BYDAY=-1FR;COUNT=3', ['05-03', '05-28', '06-25']],
    ['FREQ=MONTHLY;BYMONTHDAY=31;COUNT=3', ['05-03', '05-31', '07-31']],
    ['FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1;COUNT=2', ['05-03', '05-31']],
    ['FREQ=YEARLY;BYMONTH=11;BYDAY=4TH;COUNT=2', ['05-03', '11-25']],
  ])('by %s', (rule, expected) => {
    expect(days(`RRULE:${rule}`)).toEqual(expected);
  });

  it('comes in for a year, and only for what is still to come', () => {
    const { events } = read(only('DTSTART;VALUE=DATE:20200106', 'RRULE:FREQ=MONTHLY'));
    expect(events).toHaveLength(12);
    expect(events[0]?.startsAt).toEqual(new Date('2027-05-06'));
  });

  it('leaves out the days taken out of it, and has those put into it', () => {
    const lines = ['RRULE:FREQ=DAILY;COUNT=3', 'EXDATE;VALUE=DATE:20270504'];
    expect(days(...lines, 'RDATE;VALUE=DATE:20270520')).toEqual(['05-03', '05-05', '05-20']);
  });

  it('has the one that was moved only at its new time, under its old name', () => {
    const series = ['UID:a', 'SUMMARY:A', HOUR];
    const text = calendar(
      ...event(...series, 'DTSTART:20270503T080000Z', 'RRULE:FREQ=DAILY;COUNT=2'),
      ...event(...series, 'DTSTART:20270510T080000Z', 'RECURRENCE-ID:20270504T080000Z'),
    );
    expect(starts(text)).toEqual(['2027-05-03T08:00', '2027-05-10T08:00']);
    expect(read(text).events[1]?.part).toBe('20270504T080000Z');
  });

  it('in a way that is not read is left out, and nothing of it is taken away', () => {
    const text = only('DTSTART:20270503T080000Z', HOUR, 'RRULE:FREQ=HOURLY');
    expect(read(text)).toMatchObject({
      ...{ events: [], whole: [] },
      leftOut: [{ reason: 'repeats', count: 1, titles: ['Town hall'] }],
    });
  });
});

describe('the words', () => {
  const words = (...lines: string[]) =>
    read(only('DTSTART;VALUE=DATE:20270504', ...lines)).events[0];

  it('are read over several lines, without escapes, tags and hidden characters', () => {
    const note = 'DESCRIPTION:<p>Bring\\, <b>wa';
    expect(words('LOCATION:Ha', ' ll\u0007 B', note, '\tter</b></p>1 < 2')).toMatchObject({
      ...{ place: 'Hall B', note: 'Bring, water\n1 < 2', link: null },
    });
  });

  it('are cut where they are too long', () => {
    const { place } = words(`LOCATION:${'x'.repeat(500)}`) ?? {};
    expect(place).toHaveLength(200);
    expect(place?.endsWith('…')).toBe(true);
  });

  it('take an address as the link, but only a safe one', () => {
    const call = 'https://meet.example.test/x';
    expect(words(`LOCATION:${call}`)).toMatchObject({ place: null, link: call });
    expect(words('URL:http://example.test', `X-GOOGLE-CONFERENCE:${call}`)?.link).toBe(call);
    expect(words('URL:javascript:alert(1)')?.link).toBeNull();
  });
});

it('says why an event is left out', () => {
  const day = 'DTSTART;VALUE=DATE:20270504';
  expect(leftOut('DTSTART;VALUE=DATE:20200101')).toEqual(['over']);
  expect(leftOut(day, 'STATUS:CANCELLED')).toEqual(['canceled']);
  expect(leftOut('DTSTART:soon', 'CLASS:PRIVATE')).toEqual(['private']);
  expect(leftOut('DTSTART:20270230T100000Z')).toEqual(['time']);
  expect(leftOut('DTSTART;TZID=My zone:20270504T100000')).toEqual(['zone']);
  expect(leftOut('DTSTART:20270504T100000Z')).toEqual(['no_end']);
  expect(leftOut(day, 'DTEND;VALUE=DATE:20290504')).toEqual(['too_long']);
  expect(read(calendar(...event('UID:a', day))).leftOut).toEqual([
    { reason: 'no_title', count: 1, titles: [] },
  ]);
});

it('takes the newest of two versions of one event', () => {
  const version = (title: string, sequence: number) =>
    event('UID:a', `SUMMARY:${title}`, `SEQUENCE:${sequence}`, 'DTSTART;VALUE=DATE:20270504');
  const { events } = read(calendar(...version('New', 2), ...version('Old', 1)));
  expect(events.map(({ title }) => title)).toEqual(['New']);
});

it('refuses a file it cannot or must not take', () => {
  const daily = (uid: string) =>
    event(`UID:${uid}`, 'SUMMARY:A', 'DTSTART;VALUE=DATE:20270503', 'RRULE:FREQ=DAILY');
  const rare = 'RRULE:FREQ=DAILY;COUNT=90000;BYMONTH=2;BYMONTHDAY=31';
  const endless = Array.from({ length: 60 }, (_, i) =>
    event(`UID:${i}`, 'SUMMARY:A', 'DTSTART;VALUE=DATE:19000101', rare),
  );
  expect(problem('hello')).toBe('file.not_calendar');
  expect(problem('BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\n')).toBe('file.not_calendar');
  expect(problem(calendar(`PRODID:${PRODUCT}`))).toBe('file.own');
  expect(problem(calendar(...daily('a'), ...daily('b')))).toBe('file.too_many');
  expect(problem(calendar(...endless.flat()))).toBe('file.too_much');
});
