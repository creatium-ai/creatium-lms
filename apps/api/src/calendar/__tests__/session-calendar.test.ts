import { describe, expect, it } from 'vitest';
import { sessionCalendar } from '../session-calendar.js';

const AT = new Date('2027-01-02T08:09:10.123Z');
const DATE = {
  id: '6e6e6e6e-0000-4000-8000-000000000001',
  organisationId: '6e6e6e6e-0000-4000-8000-000000000002',
  itemId: '6e6e6e6e-0000-4000-8000-000000000003',
  startsAt: new Date('2027-05-04T08:00:00.000Z'),
  endsAt: new Date('2027-05-04T10:00:00.000Z'),
  timeZone: 'Europe/Berlin',
  place: 'Room 4, second floor',
  link: null as string | null,
  places: null,
  leader: null,
  revision: 2,
  canceledAt: null,
  remindedAt: null,
  createdAt: AT,
};
const linesOf = (title: string, over: Partial<typeof DATE> = {}) =>
  sessionCalendar(title, { ...DATE, ...over }, AT).split('\r\n');

describe('the calendar file of a session', () => {
  it('has its time in UTC, its place and a number that grows with each change', () => {
    expect(linesOf('Practice day')).toEqual([
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//open-lms//Classroom sessions//EN',
      'CALSCALE:GREGORIAN',
      'BEGIN:VEVENT',
      'UID:6e6e6e6e-0000-4000-8000-000000000001@sessions',
      'DTSTAMP:20270102T080910Z',
      'SEQUENCE:2',
      'DTSTART:20270504T080000Z',
      'DTEND:20270504T100000Z',
      'SUMMARY:Practice day',
      String.raw`LOCATION:Room 4\, second floor`,
      'END:VEVENT',
      'END:VCALENDAR',
      '',
    ]);
  });

  it('has the link, and nothing an author typed can add a line', () => {
    const link = 'https://meet.example.test/a\nATTENDEE:x';
    const lines = linesOf('Day\r\nATTENDEE:x', { link });
    expect(lines).toContain(String.raw`SUMMARY:Day\nATTENDEE:x`);
    expect(lines).toContain('URL:https://meet.example.test/aATTENDEE:x');
    expect(lines.some((line) => line.startsWith('ATTENDEE'))).toBe(false);
  });
});
