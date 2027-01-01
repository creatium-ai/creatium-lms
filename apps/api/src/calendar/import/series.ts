import { type CalendarLeftOut } from '@open-lms/contracts';
import { type Zones } from './clock.js';
import { type Budget } from './fault.js';
import { first, textOf, type Properties } from './lines.js';
import { repeatsOf, type Window } from './repeat.js';
import { ruleOf } from './rule.js';
import {
  durationOf,
  inZoneOf,
  isTime,
  momentOfTime,
  timeOf,
  timesOf,
  type FileTime,
  type NoTime,
} from './times.js';

const DAY_MS = 24 * 60 * 60 * 1000;
/** One event has one rule (RFC 5545, 3.8.5.3). Some write a second one. */
const MOST_RULES = 3;
/** Times taken out of a series, or put into it. */
const MOST_LISTED = 2000;

/** From when to when one time of an event is, as its clocks show it. */
export interface Times {
  start: FileTime;
  lasts: number;
}

const given = (event: Properties, name: string, zones: Zones): FileTime | NoTime | undefined => {
  const property = first(event, name);
  return property && timeOf(property.value, property.params.TZID, zones);
};

function lengthOf(
  event: Properties,
  { start, end }: { start: FileTime; end: FileTime | undefined },
  zones: Zones,
) {
  if (end) {
    return start.isDay
      ? end.clock - start.clock
      : momentOfTime(end, zones) - momentOfTime(start, zones);
  }
  const duration = first(event, 'DURATION');
  if (duration) {
    return durationOf(duration.value);
  }
  // A day without an end is that day. A time without one has no length (RFC 5545, 3.6.1).
  return start.isDay ? DAY_MS : 0;
}

/** When an event is, or why that cannot be said. */
export function timesOfEvent(event: Properties, zones: Zones): Times | CalendarLeftOut {
  const start = given(event, 'DTSTART', zones) ?? 'time';
  const end = given(event, 'DTEND', zones);
  if (!isTime(start)) {
    return start;
  }
  if (end !== undefined && !isTime(end)) {
    return end;
  }
  const lasts = lengthOf(event, { start, end }, zones);
  if (lasts === undefined || (end && end.isDay !== start.isDay)) {
    return 'time';
  }
  // Some write a day that ends on itself, or one and a half.
  const whole = start.isDay ? Math.max(1, Math.ceil(lasts / DAY_MS)) * DAY_MS : lasts;
  return whole > 0 ? { start, lasts: whole } : 'no_end';
}

/** All times of a property that can stand several times, or nothing if one is not read. */
function allTimes(event: Properties, name: string, zones: Zones): FileTime[] | undefined {
  const times = (event.get(name) ?? []).flatMap((property) => timesOf(property, zones));
  if (times.length > MOST_LISTED) {
    return undefined;
  }
  const read = times.filter(isTime);
  return read.length === times.length ? read : undefined;
}

/** The last time a rule allows, on the clock of the event. */
function untilOf(until: string | null, start: FileTime, zones: Zones): number | undefined {
  if (until === null) {
    return Number.POSITIVE_INFINITY;
  }
  const time = timeOf(until, undefined, zones, start.zone);
  if (!isTime(time)) {
    return undefined;
  }
  // A day as the end of something with a time: the whole of that day counts.
  return inZoneOf(start, time, zones) + (time.isDay && !start.isDay ? DAY_MS - 1 : 0);
}

const dayOf = (clock: number): number => Math.floor(clock / DAY_MS);

interface Corrections {
  out: FileTime[];
  more: FileTime[];
  start: FileTime;
  clockOf: (time: FileTime) => number;
}

/** The times of a series in the window, and those the file takes out of it, whenever they were. */
export interface Starts {
  starts: number[];
  out: number[];
}

/** Takes out the times that were taken out of the series, and adds those put into it. */
function corrected(clocks: ReadonlySet<number>, given: Corrections): Starts {
  const { out, more, start, clockOf } = given;
  const times = new Set(out.filter(({ isDay }) => !isDay).map(clockOf));
  const days = new Set(out.filter(({ isDay }) => isDay).map(({ clock }) => dayOf(clock)));
  const ofDay = start.clock - dayOf(start.clock) * DAY_MS;
  return {
    starts: [...new Set([...clocks, ...more.map(clockOf)])].filter(
      (clock) => !times.has(clock) && !days.has(dayOf(clock)),
    ),
    out: [...times, ...[...days].map((day) => day * DAY_MS + ofDay)],
  };
}

export const isSeries = (event: Properties): boolean => event.has('RRULE') || event.has('RDATE');

/** The starts of an event that repeats, on its own clock. Undefined when it cannot be read. */
export function startsOf(
  event: Properties,
  { start }: Times,
  asked: { window: Window; zones: Zones; budget: Budget },
): Starts | undefined {
  const { window, zones, budget } = asked;
  const written = event.get('RRULE') ?? [];
  const out = allTimes(event, 'EXDATE', zones);
  const more = allTimes(event, 'RDATE', zones);
  if (!out || !more || written.length > MOST_RULES || event.has('EXRULE')) {
    return undefined;
  }
  const clocks = new Set([start.clock]);
  for (const property of written) {
    const rule = ruleOf(textOf(property));
    const until = rule && untilOf(rule.until, start, zones);
    if (!rule || until === undefined) {
      return undefined;
    }
    const within = { from: window.from, to: Math.min(window.to, until) };
    repeatsOf(rule, start.clock, within, budget).forEach((clock) => clocks.add(clock));
  }
  return corrected(clocks, { out, more, start, clockOf: (time) => inZoneOf(start, time, zones) });
}
