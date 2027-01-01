/** One day in a calendar, for the whole day. */
export interface DayEntry {
  /** The same for as long as the entry is about the same thing, so a new day moves it. */
  uid: string;
  /** `2027-01-12` */
  day: string;
  title: string;
  /** Only an address made here: it is not escaped. */
  url?: string;
  description?: string;
}

/** Something at a time of its own, in a file of its own. */
export interface TimedEntry {
  uid: string;
  /** One more with each change, so that a newer file wins over an older one. */
  revision: number;
  startsAt: Date;
  endsAt: Date;
  title: string;
  place?: string;
  /** Written as the URL standard has it, so it can hold no line break. */
  url?: string;
  description?: string;
}

export interface DayCalendar {
  name: string;
  entries: readonly DayEntry[];
  /** When the file was made. */
  at: Date;
}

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

function entryLines({ uid, day, title, url, description }: DayEntry, stamp: string): string[] {
  const start = new Date(`${day}T00:00:00Z`);
  return [
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${dayValue(start)}`,
    `DTEND;VALUE=DATE:${dayValue(new Date(start.getTime() + DAY_MS))}`,
    `SUMMARY:${textValue(title)}`,
    ...(description === undefined ? [] : [`DESCRIPTION:${textValue(description)}`]),
    ...(url === undefined ? [] : [`URL:${url}`]),
    // Something is due that day; the person is not busy all day.
    'TRANSP:TRANSPARENT',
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

const fileText = (lines: readonly string[]): string =>
  ['BEGIN:VCALENDAR', 'VERSION:2.0', ...lines, 'END:VCALENDAR']
    .map((line) => folded(line) + LINE_END)
    .join('');

/** The text of an .ics file with one entry, to save in a calendar once. */
export function eventText(entry: TimedEntry, at: Date): string {
  const { uid, revision, startsAt, endsAt, title, place, url, description } = entry;
  return fileText([
    'PRODID:-//open-lms//Classroom sessions//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${compact(at)}`,
    `SEQUENCE:${revision}`,
    `DTSTART:${compact(startsAt)}`,
    `DTEND:${compact(endsAt)}`,
    `SUMMARY:${textValue(title)}`,
    ...(place === undefined ? [] : [`LOCATION:${textValue(place)}`]),
    ...(description === undefined ? [] : [`DESCRIPTION:${textValue(description)}`]),
    ...(url === undefined ? [] : [`URL:${url}`]),
    'END:VEVENT',
  ]);
}

/** The text of an .ics file. */
export function calendarText({ name, entries, at }: DayCalendar): string {
  const stamp = compact(at);
  return fileText([
    'PRODID:-//open-lms//Due dates//EN',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${textValue(name)}`,
    `REFRESH-INTERVAL;VALUE=DURATION:${ASK_AGAIN}`,
    `X-PUBLISHED-TTL:${ASK_AGAIN}`,
    ...(entries.length === 0 ? NO_ENTRIES : entries.flatMap((entry) => entryLines(entry, stamp))),
  ]);
}
