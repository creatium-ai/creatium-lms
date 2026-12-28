import { describe, expect, it } from 'vitest';
import { hidden } from '../span-redaction.js';

const KEY = `${'a-b_'.repeat(10)}xyz`;
const CUT_OFF = KEY.slice(0, 24);
const ENCODED = KEY.replaceAll('-', '%2D').replaceAll('_', '%5f');

// Most of these open no calendar, but whoever reads the log could put the address right.
describe('the key of a calendar link is left out of the log', () => {
  it.each([
    [`/calendar/${KEY}`, '/calendar/[Redacted]'],
    [`/learner-api/calendar/${KEY}.ics`, '/learner-api/calendar/[Redacted]'],
    [`/calendar//${KEY}`, '/calendar//[Redacted]'],
    [`/calendar/%2F${KEY}`, '/calendar/%2F[Redacted]'],
    [`/calendar/%0a${KEY}`, '/calendar/%0a[Redacted]'],
    [`/calendar/%20${KEY}`, '/calendar/%20[Redacted]'],
    [`/calendar/x/${KEY}`, '/calendar/x/[Redacted]'],
    [`/calendar/?x=${KEY}`, '/calendar/?x=[Redacted]'],
    [`/calendar?x=${KEY}&y=1`, '/calendar?x=[Redacted]&y=1'],
    [`/calendar?${KEY}`, '/calendar?[Redacted]'],
    [`/calendar/${ENCODED}`, '/calendar/[Redacted]'],
    [`/calendar/:${KEY}`, '/calendar/:[Redacted]'],
    [`/calendar/"${KEY}"`, '/calendar/"[Redacted]"'],
    [`/calendar/%${KEY}`, '/calendar/%[Redacted]'],
    [`/calendar${KEY}`, '/calendar[Redacted]'],
    [`/calendar//${CUT_OFF}`, '/calendar//[Redacted]'],
    [
      `https://lms.example.test/calendar%2F${KEY}`,
      'https://lms.example.test/calendar%2F[Redacted]',
    ],
    [`/sign-in?returnTo=%2Fcalendar%2F%2F${KEY}`, '/sign-in?returnTo=%2Fcalendar%2F%2F[Redacted]'],
  ])('in %s', (address, said) => {
    expect(hidden(address)).toBe(said);
  });

  it.each([
    // What tracing calls url.query: the address before it is written elsewhere.
    [`x=${KEY}`, 'x=[Redacted]'],
    [`?x=${KEY}`, '?x=[Redacted]'],
    [KEY, '[Redacted]'],
    [`/x;key=${KEY}`, '/x;key=[Redacted]'],
    [`/calender/%${KEY}`, '/calender/%[Redacted]'],
    [`/calender/${KEY}.ics`, '/calender/[Redacted].ics'],
    [`/%63alendar/${ENCODED}`, '/%63alendar/[Redacted]'],
    // With a character too many, as the proxy's pattern takes it too.
    [`/calender/${KEY}x`, '/calender/[Redacted]'],
    [`/calender/${KEY}x.ics`, '/calender/[Redacted].ics'],
    [`x=${ENCODED}x&y=1`, 'x=[Redacted]&y=1'],
  ])('also where nothing says that it is one: %s', (address, said) => {
    expect(hidden(address)).toBe(said);
  });

  it.each([
    '/calendar/v3/calendars/primary/events?singleEvents=true',
    '/me/calendar-link',
    '/people/0b0e7a52-6f1c-4d0e-9d57-2f5f0c9a1e11/invite/resend',
    `/files/${'0123456789abcdef'.repeat(4)}`,
    `/files/${'quarterly-safety-training-'.repeat(2)}handbook.pdf`,
    `select "${KEY}" from "courses"`,
  ])('and %s stays as it is', (address) => {
    expect(hidden(address)).toBe(address);
  });

  it('takes no longer for an address made to be slow', () => {
    const long = '/calendar/' + '%2F-'.repeat(20_000) + ' ';
    const start = performance.now();
    hidden(long);
    hidden(`/calendar/${'a%2'.repeat(20_000)}`);
    expect(performance.now() - start).toBeLessThan(500);
  });
});
