import { createHash } from 'node:crypto';
import {
  CALENDAR_EVENT_LIMITS,
  CALENDAR_IMPORT_LIMITS,
  type CalendarImportCheck,
  type CalendarLeftOut,
} from '@open-lms/contracts';
import { type ImportedEvent, type ImportedFile } from '@open-lms/db';
import { PRODUCT } from '../ics.js';
import { Zones, zoneOf } from './clock.js';
import { Budget, fileFault } from './fault.js';
import { first, partsOf, textOf, type Properties } from './lines.js';
import { isSeries, startsOf, timesOfEvent, type Times } from './series.js';
import { momentOfTime } from './times.js';
import { inTurns } from './turns.js';
import { Versions, type Told } from './versions.js';
import { wordsOf, type FileWords } from './words.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const EVENTS_AT_ONCE = 50;
/** A whole day stays until it is over for people further west, as everywhere else here. */
const WHOLE_DAY_GRACE_MS = 12 * 60 * 60 * 1000;

export interface ReadFile extends ImportedFile {
  leftOut: CalendarImportCheck['leftOut'];
}

interface Reading {
  now: number;
  zones: Zones;
  budget: Budget;
  events: ImportedEvent[];
  /** See `nameOf`. */
  over: Set<string>;
  /** What the file takes back: a time of a series, or with the name of no time all of it. */
  canceled: Set<string>;
  /** Events that the file says something about that is not read: nothing of them is taken away. */
  unsure: Set<string>;
  leftOut: Map<CalendarLeftOut, string[]>;
}

const short = (words: string): string => createHash('sha256').update(words).digest('hex');

/** `20270504T080000Z`: the same for a time of a series, whichever zone it is written in. */
const partOf = (moment: number): string =>
  new Date(moment).toISOString().replaceAll(/[-:]|\.\d+/g, '');

const nameOf = ({ uid, part }: { uid: string; part: string }): string => `${uid} ${part}`;

const TAKEN_BACK: ReadonlySet<CalendarLeftOut> = new Set(['canceled', 'private']);
const SURE: ReadonlySet<CalendarLeftOut> = new Set(['over', 'canceled', 'private']);

function leaveOut(reading: Reading, told: Told, reason: CalendarLeftOut): void {
  const { leftOut, unsure } = reading;
  const titles = leftOut.get(reason) ?? [];
  titles.push(wordsOf(told.event).title);
  leftOut.set(reason, titles);
  if (TAKEN_BACK.has(reason)) {
    reading.canceled.add(nameOf(told));
  }
  if (!SURE.has(reason)) {
    unsure.add(told.uid);
  }
}

/** Why an event does not come in, whenever it is. */
function whyNot({ event }: Told, { title }: FileWords, lasts: number): CalendarLeftOut | null {
  const visibility = textOf(first(event, 'CLASS')).trim().toUpperCase();
  const isCanceled = textOf(first(event, 'STATUS')).trim().toUpperCase() === 'CANCELLED';
  const reasons: [boolean, CalendarLeftOut][] = [
    [isCanceled, 'canceled'],
    [visibility === 'PRIVATE' || visibility === 'CONFIDENTIAL', 'private'],
    [title === '', 'no_title'],
    [lasts > CALENDAR_EVENT_LIMITS.days * DAY_MS, 'too_long'],
  ];
  return reasons.find(([holds]) => holds)?.[1] ?? null;
}

interface OneTime {
  uid: string;
  part: string;
  words: FileWords;
  times: Times;
}

/** One time of an event as it can stand here, or nothing if it is over. */
function eventAt(reading: Reading, one: OneTime): boolean {
  const { uid, part, words, times } = one;
  const { start, lasts } = times;
  const startsAt = momentOfTime(start, reading.zones);
  const endsAt = startsAt + lasts;
  if (endsAt + (start.isDay ? WHOLE_DAY_GRACE_MS : 0) <= reading.now) {
    reading.over.add(nameOf(one));
    return false;
  }
  if (reading.events.length >= CALENDAR_EVENT_LIMITS.coming) {
    throw fileFault('file.too_many', 'There are too many events in the file');
  }
  const allDay = start.isDay;
  // The zone is left out of it: whose browser sent the file can decide that one.
  const hash = short(JSON.stringify([words, allDay, startsAt, endsAt]));
  reading.events.push({
    ...words,
    ...{ uid, part, hash, allDay },
    timeZone: start.isMoment ? reading.zones.own : start.zone,
    startsAt: new Date(startsAt),
    endsAt: new Date(endsAt),
  });
  return true;
}

/** All times of an event that are still to come. Those with a version of their own are left to it. */
function readSeries(reading: Reading, told: Told, words: FileWords, times: Times): void {
  const { now, zones, budget } = reading;
  const { start, lasts } = times;
  const window = {
    from: now - lasts - 2 * DAY_MS,
    to: now + CALENDAR_IMPORT_LIMITS.days * DAY_MS,
  };
  const found = startsOf(told.event, times, { window, zones, budget });
  if (!found) {
    leaveOut(reading, told, 'repeats');
    return;
  }
  const nameAt = (clock: number): string => partOf(momentOfTime({ ...start, clock }, zones));
  found.out.forEach((clock) => {
    reading.canceled.add(nameOf({ uid: told.uid, part: nameAt(clock) }));
  });
  const came = found.starts
    // The first one comes in however far ahead it is.
    .filter((clock) => clock <= window.to || clock === start.clock)
    .map((clock) => {
      const at = { ...start, clock };
      const part = nameAt(clock);
      const one = { uid: told.uid, part, words, times: { start: at, lasts } };
      return !told.replaced.has(part) && eventAt(reading, one);
    });
  if (!came.includes(true) && told.replaced.size === 0) {
    leaveOut(reading, told, 'over');
  }
}

function read(reading: Reading, told: Told): void {
  const words = wordsOf(told.event);
  const times = timesOfEvent(told.event, reading.zones);
  // What is canceled or private says so whatever else is wrong with it.
  const why = whyNot(told, words, typeof times === 'string' ? 0 : times.lasts);
  if (typeof times === 'string') {
    leaveOut(reading, told, why ?? times);
  } else if (why !== null) {
    leaveOut(reading, told, why);
  } else if (told.part === '' && isSeries(told.event)) {
    readSeries(reading, told, words, times);
  } else if (!eventAt(reading, { ...told, words, times })) {
    leaveOut(reading, told, 'over');
  }
}

/** Whether a time of a series was before today, which is why the file need not name it. */
function isPast({ now, canceled }: Reading, { uid, part }: { uid: string; part: string }) {
  const isTakenBack =
    canceled.has(nameOf({ uid, part })) || canceled.has(nameOf({ uid, part: '' }));
  return part !== '' && part <= partOf(now) && !isTakenBack;
}

/** The zone of times that say none: that of the calendar, else that of whoever sends the file. */
const zoneOfCalendar = (calendar: Properties, ownZone: string): string =>
  zoneOf(textOf(first(calendar, 'X-WR-TIMEZONE')).trim()) ?? ownZone;

/** The events of an .ics file that are still to come, each time of a repeated one on its own. */
export async function readCalendarFile(
  text: string,
  asked: { ownZone: string; now: Date },
): Promise<ReadFile> {
  const budget = new Budget();
  const { calendar, events } = await partsOf(text, budget);
  if (textOf(first(calendar, 'PRODID')) === PRODUCT) {
    throw fileFault('file.own', 'This file was made by the calendar link of an LMS');
  }
  const zones = new Zones(zoneOfCalendar(calendar, asked.ownZone));
  const versions = new Versions({ zones, short, partOf });
  await inTurns(events, EVENTS_AT_ONCE, (event) => versions.add(event));
  const reading: Reading = {
    ...{ now: asked.now.getTime(), zones, budget, events: [], over: new Set() },
    ...{ unsure: new Set(versions.unsure), leftOut: new Map(), canceled: new Set() },
  };
  // One of them can have very many times, so each of them is a turn.
  await inTurns(versions.all(), 1, (told) => read(reading, told));
  return {
    events: reading.events,
    whole: versions.uids().filter((uid) => !reading.unsure.has(uid)),
    isOver: (one) => reading.over.has(nameOf(one)) || isPast(reading, one),
    leftOut: [...reading.leftOut].map(([reason, titles]) => ({
      ...{ reason, count: titles.length },
      titles: titles.filter(Boolean).slice(0, CALENDAR_IMPORT_LIMITS.named),
    })),
  };
}
