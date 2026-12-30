import { describe, expect, it } from 'vitest';
import { dayPlaceIn, readDay } from '../days.js';

const JANUARY_14 = { day: '2027-01-14' };

describe('reading a day', () => {
  it.each([
    '2027-01-14',
    '2027-1-14',
    '2027/01/14',
    '14.01.2027',
    '14.1.2027',
    '14/1/2027',
    '1/14/2027',
    '14-01-2027',
    '14 Jan 2027',
    '14-Jan-2027',
    '14 January 2027',
    'Jan 14, 2027',
    'JANUARY 14 2027',
  ])('takes %s for January 14, 2027', (typed) => {
    expect(readDay(typed, undefined)).toEqual(JANUARY_14);
  });

  it.each([
    'soon',
    '14',
    '46036',
    '14/1/27',
    '14-Jan-27',
    '2027-13-01',
    '2027-02-30',
    '30.02.2027',
    '31/31/2027',
    '30/2/2027',
    '14 Foo 2027',
    '14 Ja 2027',
    '1999-12-31',
    '3000-01-01',
    '2027-01-14 10:00',
    '2027-01-14T00:00:00Z',
    '1/14-2027',
    'in 14 days',
  ])('refuses %s', (typed) => {
    expect(readDay(typed, 'first')).toBe('bad');
  });

  it('takes the years that whoever reads allows', () => {
    const years = { first: 1000, last: 9999 };
    expect(readDay('1 Mar 1998', undefined)).toBe('bad');
    expect(readDay('1 Mar 1998', undefined, years)).toEqual({ day: '1998-03-01' });
    expect(readDay('0999-12-31', undefined, years)).toBe('bad');
    expect(dayPlaceIn(['3/14/1998'])).toBeUndefined();
    expect(dayPlaceIn(['3/14/1998'], years)).toBe('second');
  });

  it('knows a leap year', () => {
    expect(readDay('2028-02-29', undefined)).toEqual({ day: '2028-02-29' });
    expect(readDay('2027-02-29', undefined)).toBe('bad');
  });

  it('does not guess which number is the day', () => {
    expect(readDay('3/4/2027', undefined)).toBe('unclear');
    expect(readDay('3/4/2027', 'first')).toEqual({ day: '2027-04-03' });
    expect(readDay('3/4/2027', 'second')).toEqual({ day: '2027-03-04' });
    expect(readDay('3/3/2027', undefined)).toEqual({ day: '2027-03-03' });
  });

  it('takes the only reading there is, whatever the rest of the file says', () => {
    expect(readDay('1/14/2027', 'first')).toEqual(JANUARY_14);
  });
});

describe('where the day stands in a file', () => {
  it.each([
    [['3/4/2027', '14/1/2027'], 'first'],
    [['3/4/2027', '1/14/2027'], 'second'],
    [['3/4/2027', '5/6/2027'], undefined],
    [['14/1/2027', '1/14/2027'], undefined],
    // These say nothing: they are not in question, or are no day at all.
    [['2027-01-14', '14.01.2027', '14 Jan 2027', '31/31/2027', ''], undefined],
  ] as const)('%j: %s', (cells, place) => {
    expect(dayPlaceIn(cells)).toBe(place);
  });
});
