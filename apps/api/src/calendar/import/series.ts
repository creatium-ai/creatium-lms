import { type CalendarLeftOut } from '@open-lms/contracts';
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

/** From when to when one time of an event is, as its clocks show it. */
export interface Times {
  start: FileTime;
  lasts: number;
}

const given = (event: Properties, name: string, ownZone: string): FileTime | NoTime | undefined => {
  const property = first(event, name);
  return property && timeOf(property.value, property.params.TZID, ownZone);
};

function lengthOf(event: Properties, start: FileTime, end: FileTime | undefined) {
  if (end) {
    return start.isDay ? end.clock - start.clock : momentOfTime(end) - momentOfTime(start);
  }
  const duration = first(event, 'DURATION');
  if (duration) {
    return durationOf(duration.value);
  }
  // A day without an end is that day. A time without one has no length (RFC 5545, 3.6.1).
  return start.isDay ? DAY_MS : 0;
}

/** When an event is, or why that cannot be said. */
export function timesOfEvent(event: Properties, ownZone: string): Times | CalendarLeftOut {
  const start = given(event, 'DTSTART', ownZone) ?? 'time';
  const end = given(event, 'DTEND', ownZone);
  if (!isTime(start)) {
    return start;
  }
  if (end !== undefined && !isTime(end)) {
    return end;
  }
  const lasts = lengthOf(event, start, end);
  if (lasts === undefined || (end && end.isDay !== start.isDay)) {
    return 'time';
  }
  // Some write a day that ends on itself.
  const whole = start.isDay ? Math.max(DAY_MS, lasts) : lasts;
  return whole > 0 ? { start, lasts: whole } : 'no_end';
}

/** All times of a property that can stand several times, or nothing if one is not read. */
function allTimes(event: Properties, name: string, ownZone: string): FileTime[] | undefined {
  const times = (event.get(name) ?? []).flatMap((property) => timesOf(property, ownZone));
  const read = times.filter(isTime);
  return read.length === times.length ? read : undefined;
}

/** The last time a rule allows, on the clock of the event. */
function untilOf(until: string | null, start: FileTime): number | undefined {
  if (until === null) {
    return Number.POSITIVE_INFINITY;
  }
  const time = timeOf(until, undefined, start.zone);
  if (!isTime(time)) {
    return undefined;
  }
  // A day as the end of something with a time: the whole of that day counts.
  return inZoneOf(start, time) + (time.isDay && !start.isDay ? DAY_MS - 1 : 0);
}

const dayOf = (clock: number): number => Math.floor(clock / DAY_MS);

/** Takes out the times that were taken out of the series, and adds those put into it. */
function corrected(clocks: number[], start: FileTime, out: FileTime[], more: FileTime[]) {
  const times = new Set(out.filter(({ isDay }) => !isDay).map((time) => inZoneOf(start, time)));
  const days = new Set(out.filter(({ isDay }) => isDay).map(({ clock }) => dayOf(clock)));
  return [...new Set([...clocks, ...more.map((time) => inZoneOf(start, time))])].filter(
    (clock) => !times.has(clock) && !days.has(dayOf(clock)),
  );
}

export const isSeries = (event: Properties): boolean => event.has('RRULE') || event.has('RDATE');

/** The starts of an event that repeats, on its own clock. Undefined when it cannot be read. */
export function startsOf(
  event: Properties,
  { start }: Times,
  asked: { window: Window; ownZone: string; budget: Budget },
): number[] | undefined {
  const { window, ownZone, budget } = asked;
  const rules = (event.get('RRULE') ?? []).map((property) => ruleOf(textOf(property)));
  const out = allTimes(event, 'EXDATE', ownZone);
  const more = allTimes(event, 'RDATE', ownZone);
  const clocks = new Set([start.clock]);
  for (const rule of rules) {
    const until = rule && untilOf(rule.until, start);
    if (!rule || until === undefined) {
      return undefined;
    }
    const within = { from: window.from, to: Math.min(window.to, until) };
    repeatsOf(rule, start.clock, within, budget).forEach((clock) => clocks.add(clock));
  }
  return out && more && !event.has('EXRULE') ? corrected([...clocks], start, out, more) : undefined;
}
