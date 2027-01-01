import type { MyCalendarEntry } from '@open-lms/contracts';
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import { Agenda } from '../Agenda';
import { monthsOf } from '../months';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);

const id = (last: number) => `11111111-1111-4111-8111-00000000000${last}`;
type Event = Extract<MyCalendarEntry, { kind: 'event' }>;
const event = (last: number, title: string, more: Partial<Event> = {}): Event => ({
  ...{ kind: 'event', id: id(last), title, allDay: false, place: null, link: null, note: null },
  ...{ startsAt: '2027-05-31T23:00:00.000Z', endsAt: '2027-06-01T00:30:00.000Z' },
  ...more,
});
const DAYS = { allDay: true, startsAt: '2027-06-01T00:00:00.000Z' };
const LATE: MyCalendarEntry = { kind: 'due', id: id(1), title: 'Fire safety', day: '2027-05-10' };
const DUE: MyCalendarEntry = { kind: 'due', id: id(2), title: 'Lifting', day: '2027-06-01' };
const TALK = event(3, 'Evening talk', { place: 'Hall A', link: 'https://example.test/live' });
const HOLIDAY = event(4, 'Holiday', { ...DAYS, endsAt: '2027-06-02T00:00:00.000Z' });
const ITEMS = [LATE, TALK, HOLIDAY, DUE];
const shape = (zone: string, items = ITEMS, now = '2027-05-20T12:00:00.000Z') =>
  monthsOf(items, { zone, now }).map(({ name, rows }) => [
    name,
    rows.map(({ entry, time }) => `${entry.title}: ${time}`),
  ]);

describe('the months', () => {
  it('have what is overdue first, then events and due dates together', () => {
    expect(shape('UTC')).toEqual([
      ['Overdue', ['Fire safety: Was due May 10']],
      ['May 2027', ['Evening talk: 11:00 PM to Jun 1, 12:30 AM']],
      ['June 2027', ['Holiday: All day', 'Lifting: Course due']],
    ]);
  });

  it('follow the clock of the reader for a time, and never for a whole day or a due date', () => {
    expect(shape('Asia/Tokyo')[1]).toEqual([
      'June 2027',
      ['Holiday: All day', 'Lifting: Course due', 'Evening talk: 8:00 AM to 9:30 AM'],
    ]);
    expect(shape('America/New_York')[2]?.[1]).toEqual(['Holiday: All day', 'Lifting: Course due']);
  });

  it('have an event of tonight in the month of the reader, where UTC is in the next one', () => {
    const now = '2027-06-01T00:10:00.000Z';
    expect(shape('America/New_York', [TALK], now)).toEqual([
      ['May 2027', ['Evening talk: 7:00 PM to 8:30 PM']],
    ]);
    const due: MyCalendarEntry = { kind: 'due', id: id(2), title: 'Lifting', day: '2027-05-31' };
    const long = event(5, 'Fair', { startsAt: '2027-04-28T08:00:00.000Z' });
    const early = shape('Asia/Tokyo', [long, due], '2027-05-31T23:10:00.000Z');
    expect(early.map(([name]) => name)).toEqual(['May 2027', 'June 2027']);
  });

  it('keep an event that goes on in the month it is now', () => {
    const long = event(5, 'Fair', {
      ...{ allDay: true, startsAt: '2027-04-28T00:00:00.000Z' },
      endsAt: '2027-05-25T00:00:00.000Z',
    });
    expect(shape('UTC', [long])).toEqual([
      ['May 2027', ['Fair: Wed, Apr 28, 2027 to Mon, May 24, 2027']],
    ]);
  });
});

describe('the page', () => {
  beforeEach(() => resetNavigation());
  afterEach(cleanup);

  it('leads to a course, and to the link of an event in a window of its own', () => {
    renderInTheme(<Agenda items={ITEMS} />);
    const row = (name: string) => within(screen.getByText(name).closest('li')!);
    expect(row('Lifting').getByRole('link').getAttribute('href')).toBe(`/courses/${id(2)}`);
    const link = row('Evening talk').getByRole('link');
    expect([link.getAttribute('target'), link.getAttribute('rel')]).toEqual([
      '_blank',
      'noreferrer',
    ]);
    expect(screen.getByText(/^Times are in /)).toBeTruthy();
  });

  it('says so when nothing is coming, and names no zone', () => {
    renderInTheme(<Agenda items={[]} />);
    expect(screen.getByText('Nothing coming up')).toBeTruthy();
    expect(screen.queryByText(/^Times are in /)).toBeNull();
  });
});
