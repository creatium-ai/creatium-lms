import { randomUUID } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { compact, dayMs, instantOf, timezone, zoneClock } from './time.mjs';

const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const date = /^(?:19|20|21)\d\d-\d\d-\d\d$/;
const crlf = '\r\n';

function wall(day, clock) {
  if (
    typeof day !== 'string' ||
    typeof clock !== 'string' ||
    !date.test(day) ||
    !time.test(clock)
  ) {
    throw new RangeError();
  }
  const instant = Date.parse(day + 'T' + clock + ':00Z');
  if (new Date(instant).toISOString().slice(0, 10) !== day) {
    throw new RangeError();
  }
  return instant;
}

function fold(line) {
  let width = 0;
  let result = '';
  for (const char of line) {
    const size = Buffer.byteLength(char);
    if (width + size > 75) {
      result += crlf + ' ';
      width = 1;
    }
    result += char;
    width += size;
  }
  return result;
}

function escaped(value) {
  return value
    .replaceAll(/\r\n?|[\n\u0085\u2028\u2029]/g, '\n')
    .replaceAll(/[^\P{Cc}\n]/gu, '')
    .replaceAll(/[\\;,]/g, '\\$&')
    .replaceAll('\n', '\\n');
}

export function learningTime(
  { day, start, end, weeks },
  zone = Intl.DateTimeFormat().resolvedOptions().timeZone,
  title = 'Learning time',
) {
  const begin = wall(day, start);
  const finish = wall(day, end);
  if (finish <= begin || ![1, 4, 12, 52].includes(weeks)) {
    throw new RangeError();
  }
  const offset = zoneClock(zone);
  const week = dayMs * 7;
  for (let i = 0; i < weeks; i++) {
    instantOf(begin + week * i, offset);
    instantOf(finish + week * i, offset);
  }
  // Some calendar importers default to Sunday when BYDAY is implicit.
  const weekday = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][new Date(begin).getUTCDay()];
  const repeat = weeks === 1 ? [] : ['RRULE:FREQ=WEEKLY;BYDAY=' + weekday + ';COUNT=' + weeks];
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Open LMS//Learning time//EN',
    'CALSCALE:GREGORIAN',
    ...timezone(zone, offset, begin, finish + week * (weeks - 1)),
    'BEGIN:VEVENT',
    'UID:' + randomUUID(),
    'DTSTAMP:' + compact(Date.now()) + 'Z',
    'DTSTART;TZID=' + zone + ':' + compact(begin),
    'DTEND;TZID=' + zone + ':' + compact(finish),
    ...repeat,
    'SUMMARY:' + escaped(title),
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(fold).join(crlf) + crlf;
}
