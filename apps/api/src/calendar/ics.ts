interface Entry {
  /** The same for as long as the entry is about the same thing, so a new day moves it. */
  uid: string;
  title: string;
  /** As `new URL` writes it: it is not escaped. */
  url?: string;
  description?: string;
  place?: string;
  /** One more with each change, which tells an app that what it has is old. */
  revision?: number;
}

/** One day in a calendar, for the whole day. */
export interface DayEntry extends Entry {
  /** `2027-01-12` */
  day: string;
}

/** From one moment to another, or whole days from one midnight in UTC to another. */
export interface SpanEntry extends Entry {
  allDay: boolean;
  startsAt: Date;
  endsAt: Date;
}
type AnyEntry = DayEntry | SpanEntry;

export interface Calendar {
  name: string;
  entries: readonly AnyEntry[];
  /** When the file was made. */
  at: Date;
}

/** Who made the file. An import knows its own files by it. */
export const PRODUCT = '-//open-lms//Due dates//EN';
const LINE_END = '\r\n';
const LINE_OCTETS = 75;
const DAY_MS = 24 * 60 * 60_000;
/** Calendar apps ask this often at most; many choose for themselves. */
const ASK_AGAIN = 'PT6H';

const LINE_BREAKS = /\r\n?|[\n\u0085\u2028\u2029]/g;
// eslint-disable-next-line no-control-regex -- RFC 5545 allows no control character but the tab.
const CONTROLS = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g;

/** RFC 5545, 3.3.11. What a person typed can end neither its value nor its line. */
export const textValue = (text: string): string =>
  text
    .replaceAll(LINE_BREAKS, '\n')
    .replaceAll(CONTROLS, '')
    .replaceAll(/[\\;,]/g, String.raw`\$&`)
    .replaceAll('\n', String.raw`\n`);

/** RFC 5545, 3.1: at most 75 octets a line, and never a break inside a character. */
export function folded(line: string): string {
  let out = '';
  let octets = 0;
  for (const character of line) {
    const size = Buffer.byteLength(character);
    if (octets + size > LINE_OCTETS) {
      out += `${LINE_END} `;
      octets = 1;
    }
    out += character;
    octets += size;
  }
  return out;
}

const compact = (date: Date): string => date.toISOString().replaceAll(/[-:]|\.\d+/g, '');
const dayValue = (date: Date): string => compact(date).slice(0, 'YYYYMMDD'.length);

function spanOf(entry: AnyEntry): Omit<SpanEntry, keyof Entry> {
  if (!('day' in entry)) {
    return entry;
  }
  const startsAt = new Date(`${entry.day}T00:00:00Z`);
  return { allDay: true, startsAt, endsAt: new Date(startsAt.getTime() + DAY_MS) };
}

const timeLine = (name: string, at: Date, allDay: boolean): string =>
  allDay ? `${name};VALUE=DATE:${dayValue(at)}` : `${name}:${compact(at)}`;
const textLine = (name: string, text: string | undefined): string[] =>
  text === undefined ? [] : [`${name}:${textValue(text)}`];

function entryLines(entry: AnyEntry, stamp: string): string[] {
  const { uid, title, url, description, place, revision } = entry;
  const { allDay, startsAt, endsAt } = spanOf(entry);
  return [
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${stamp}`,
    ...(revision === undefined ? [] : [`SEQUENCE:${revision}`]),
    timeLine('DTSTART', startsAt, allDay),
    timeLine('DTEND', endsAt, allDay),
    `SUMMARY:${textValue(title)}`,
    ...textLine('DESCRIPTION', description),
    ...textLine('LOCATION', place),
    ...(url === undefined ? [] : [`URL:${url}`]),
    // Nobody is busy all day with what is due, or with a day that has a name.
    `TRANSP:${allDay ? 'TRANSPARENT' : 'OPAQUE'}`,
    'END:VEVENT',
  ];
}

// A calendar has to hold something (RFC 5545, 3.6), so one without entries names its time zone.
const NO_ENTRIES = [
  'BEGIN:VTIMEZONE',
  'TZID:Etc/UTC',
  'BEGIN:STANDARD',
  'DTSTART:19700101T000000',
  'TZOFFSETFROM:+0000',
  'TZOFFSETTO:+0000',
  'END:STANDARD',
  'END:VTIMEZONE',
];

/** The text of an .ics file. */
export function calendarText({ name, entries, at }: Calendar): string {
  const stamp = compact(at);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:${PRODUCT}`,
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${textValue(name)}`,
    `REFRESH-INTERVAL;VALUE=DURATION:${ASK_AGAIN}`,
    `X-PUBLISHED-TTL:${ASK_AGAIN}`,
    ...(entries.length === 0 ? NO_ENTRIES : entries.flatMap((entry) => entryLines(entry, stamp))),
    'END:VCALENDAR',
  ];
  return lines.map((line) => folded(line) + LINE_END).join('');
}
