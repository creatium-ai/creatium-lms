import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import test from 'node:test';
import { learningTime } from '../event.mjs';
import { instantOf, zoneClock } from '../time.mjs';

const fields = { day: '2027-03-07', start: '09:00', end: '09:30', weeks: 1 };
const ny = 'America/New_York';

test('single event, half-hour and quarter-hour time zones', () => {
  for (const [zone, offset] of [
    ['Asia/Kolkata', '+0530'],
    ['Asia/Kathmandu', '+0545'],
    ['UTC', '+0000'],
  ]) {
    const event = learningTime(fields, zone);
    assert.ok(event.includes('DTSTART;TZID=' + zone + ':20270307T090000\r\n'));
    assert.ok(event.includes('DTEND;TZID=' + zone + ':20270307T093000\r\n'));
    assert.ok(event.includes('TZOFFSETTO:' + offset));
    assert.doesNotMatch(event, /RRULE/);
    assert.match(event, /END:VCALENDAR\r\n$/);
  }
});
test('weekly stays on local time across spring and fall', () => {
  const event = learningTime({ ...fields, weeks: 52 }, ny);
  assert.match(event, /RRULE:FREQ=WEEKLY;BYDAY=SU;COUNT=52\r\n/);
  assert.match(event, /DTSTART:20270314T020000\r\nTZOFFSETFROM:-0500\r\nTZOFFSETTO:-0400/);
  assert.match(event, /DTSTART:20271107T020000\r\nTZOFFSETFROM:-0400\r\nTZOFFSETTO:-0500/);
  const offset = zoneClock(ny);
  const hours = (day) => new Date(instantOf(Date.UTC(2027, 2, day, 9), offset)).getUTCHours();
  assert.deepEqual([hours(7), hours(14)], [14, 13]);
});
test('southern summer time and transition at half an hour', () => {
  const event = learningTime({ ...fields, weeks: 12 }, 'Australia/Lord_Howe');
  assert.match(event, /TZOFFSETFROM:\+1100\r\nTZOFFSETTO:\+1030/);
});
test('rejects missing times, also on a repeat, and uses first repeated hour', () => {
  for (const day of ['2027-03-07', '2027-03-14']) {
    assert.throws(() => learningTime({ ...fields, day, start: '02:30', weeks: 4 }, ny), RangeError);
  }
  const first = instantOf(Date.UTC(2027, 10, 7, 1, 30), zoneClock(ny));
  assert.equal(new Date(first).toISOString(), '2027-11-07T05:30:00.000Z');
});
test('untrusted input cannot introduce an alarm, a URL, or another event', () => {
  for (const bad of [
    { day: '2026-02-29' },
    { start: '25:00' },
    { start: '10:00' },
    { weeks: 2 },
    { end: '09:30\r\nURL:bad' },
  ]) {
    assert.throws(() => learningTime({ ...fields, ...bad }, ny), RangeError);
  }
  const title = '📚'.repeat(60) + '\r\nBEGIN:VALARM\u0000\u2028URL:bad;one,two\\three';
  const event = learningTime(fields, 'UTC', title);
  assert.ok(event.split('\r\n').every((line) => Buffer.byteLength(line) <= 75));
  const plain = event.replaceAll('\r\n ', '');
  assert.ok(plain.includes('📚'.repeat(60) + String.raw`\nBEGIN:VALARM\nURL:bad\;one\,two\\three`));
  assert.doesNotMatch(plain, /^(?:BEGIN:VALARM|URL:)/m);
});

test('a Monday start explicitly schedules Mondays, also east of UTC', () => {
  const monday = { ...fields, day: '2027-01-04', weeks: 12 };
  const event = learningTime(monday, 'Asia/Kolkata');
  assert.match(event, /RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=12\r\n/);
});
