import { type Budget, fileFault } from './fault.js';
import { inTurns } from './turns.js';

/** One property of RFC 5545, such as `DTSTART;TZID=Europe/Berlin:20270504T100000`. */
export interface Property {
  name: string;
  params: Readonly<Record<string, string>>;
  value: string;
}
/** All properties of one part of the file, by name. */
export type Properties = Map<string, Property[]>;

export interface CalendarParts {
  calendar: Properties;
  events: Properties[];
}

/** Where a mark first is outside of quotes, or -1. */
function outsideQuotes(text: string, mark: string): number {
  let isQuoted = false;
  for (let at = 0; at < text.length; at += 1) {
    if (text[at] === '"') {
      isQuoted = !isQuoted;
    } else if (!isQuoted && text[at] === mark) {
      return at;
    }
  }
  return -1;
}

function paramsOf(text: string): Record<string, string> {
  const params: Record<string, string> = {};
  let rest = text;
  while (rest !== '') {
    const end = outsideQuotes(rest, ';');
    const one = end < 0 ? rest : rest.slice(0, end);
    rest = end < 0 ? '' : rest.slice(end + 1);
    const equals = one.indexOf('=');
    if (equals > 0) {
      params[one.slice(0, equals).toUpperCase()] = one.slice(equals + 1).replaceAll('"', '');
    }
  }
  return params;
}

function propertyOf(line: string): Property | undefined {
  const colon = outsideQuotes(line, ':');
  if (colon < 1) {
    return undefined;
  }
  const head = line.slice(0, colon);
  const semicolon = head.indexOf(';');
  const name = semicolon < 0 ? head : head.slice(0, semicolon);
  const params = semicolon < 0 ? {} : paramsOf(head.slice(semicolon + 1));
  return { name: name.toUpperCase(), params, value: line.slice(colon + 1) };
}

/** A long line goes on in the next one, which then starts with a space or a tab. */
const unfolded = (text: string): string[] =>
  text
    .replaceAll(/\r\n?/g, '\n')
    .replaceAll(/\n[ \t]/g, '')
    .split('\n');

function add(to: Properties, property: Property): void {
  const known = to.get(property.name);
  if (known) {
    known.push(property);
  } else {
    to.set(property.name, [property]);
  }
}

const CALENDAR = 'VCALENDAR';
const EVENT = 'VEVENT';

/** Keeps what is said of the calendar and of its events. Reminders and tasks are not read. */
class Reader {
  readonly calendar: Properties = new Map();
  readonly events: Properties[] = [];
  private readonly open: string[] = [];
  private hasCalendar = false;

  take(property: Property): void {
    const part = property.value.trim().toUpperCase();
    if (property.name === 'BEGIN') {
      this.begin(part);
    } else if (property.name === 'END') {
      this.open.pop();
    } else {
      this.keep(property);
    }
  }

  get isWhole(): boolean {
    return this.hasCalendar && this.open.length === 0;
  }

  private begin(part: string): void {
    this.hasCalendar ||= part === CALENDAR;
    this.open.push(part);
    if (part === EVENT) {
      this.events.push(new Map());
    }
  }

  private keep(property: Property): void {
    const part = this.open.at(-1);
    const of = part === EVENT ? this.events.at(-1) : this.calendar;
    if (of && (part === EVENT || part === CALENDAR)) {
      add(of, property);
    }
  }
}

const LINES_AT_ONCE = 2000;
const LINE_COST = 5;
// Times in other zones are what takes long: an event has two, and some lines have a list of them.
const EVENT_COST = 200;
const LISTED_COST = 200;
const LISTS = new Set(['EXDATE', 'RDATE']);

function costOf({ name, value }: Property): number {
  if (LISTS.has(name)) {
    return value.split(',').length * LISTED_COST;
  }
  return name === 'BEGIN' ? EVENT_COST : 0;
}

/** The events of a file and what is said of the whole calendar. */
export async function partsOf(text: string, budget: Budget): Promise<CalendarParts> {
  const reader = new Reader();
  await inTurns(unfolded(text), LINES_AT_ONCE, (line) => {
    budget.spend(LINE_COST);
    const property = propertyOf(line);
    if (property) {
      budget.spend(costOf(property));
      reader.take(property);
    }
  });
  if (!reader.isWhole) {
    throw fileFault('file.not_calendar', 'This is not a whole calendar file');
  }
  return { calendar: reader.calendar, events: reader.events };
}

export const first = (of: Properties, name: string): Property | undefined => of.get(name)?.[0];

const ESCAPED = /\\([\\;,nN])/g;
/** RFC 5545, 3.3.11. */
export const textOf = (property: Property | undefined): string =>
  (property?.value ?? '').replaceAll(ESCAPED, (_, mark: string) =>
    mark.toLowerCase() === 'n' ? '\n' : mark,
  );
