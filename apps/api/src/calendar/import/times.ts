import { TimeZone } from '@open-lms/contracts';
import { clockAt, momentOf } from './clock.js';
import { type Property } from './lines.js';
import { WINDOWS_ZONES } from './windows-zones.js';

/** A day, or what the clocks of a zone show. See `clockAt` for what `clock` is. */
export interface FileTime {
  isDay: boolean;
  clock: number;
  /** The zone its clock is in. A day has the same for everyone. */
  zone: string;
  /** Whether the file gives the moment itself, and so no zone to show it in. */
  isMoment: boolean;
}
export type NoTime = 'time' | 'zone';

const UTC = 'UTC';
const VALUE = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/;
const [FIRST_YEAR, LAST_YEAR] = [1900, 2200];
/** `/freeassociation.sourceforge.net/Europe/Berlin`: some write who made the name before it. */
const AT_THE_END = /\/([A-Za-z]+\/[A-Za-z_]+)$/;

const known = (name: string | undefined): string | undefined =>
  name !== undefined && TimeZone.safeParse(name).success ? name : undefined;

/** The zone as the rest of the LMS names it, or nothing for one that only this file knows. */
export const zoneOf = (name: string): string | undefined =>
  WINDOWS_ZONES.get(name) ?? known(name) ?? known(AT_THE_END.exec(name)?.[1]);

/** What the digits say, or nothing for a day or an hour there is not, such as February 30. */
function clockOf([, year, month, day, hour = '00', minute = '00', second = '00']: string[]) {
  const text = `${year}-${month}-${day}T${hour}:${minute}`;
  const clock = Date.parse(`${text}:00Z`);
  const isThere = !Number.isNaN(clock) && new Date(clock).toISOString().startsWith(text);
  const isNear = Number(year) >= FIRST_YEAR && Number(year) <= LAST_YEAR;
  // A leap second is the last one of its minute here.
  return isThere && isNear ? clock + Math.min(Number(second), 59) * 1000 : undefined;
}

/** `ownZone` is for a time that says no zone. */
export function timeOf(
  value: string,
  tzid: string | undefined,
  ownZone: string,
): FileTime | NoTime {
  const found = VALUE.exec(value.trim());
  const clock = found ? clockOf([...found]) : undefined;
  if (!found || clock === undefined) {
    return 'time';
  }
  const [, , , , hour, , , inUtc] = found;
  if (hour === undefined || inUtc) {
    const isDay = hour === undefined;
    return { isDay, clock, zone: UTC, isMoment: !isDay };
  }
  const zone = tzid === undefined ? ownZone : zoneOf(tzid);
  return zone === undefined ? 'zone' : { isDay: false, clock, zone, isMoment: false };
}

/** All times of a property: `EXDATE` and `RDATE` can have several. */
export const timesOf = ({ value, params }: Property, ownZone: string): (FileTime | NoTime)[] =>
  value.split(',').map((one) => timeOf(one, params.TZID, ownZone));

export const isTime = (time: FileTime | NoTime): time is FileTime => typeof time === 'object';

/** The moment of a time. A day starts at midnight in UTC, as every whole day here does. */
export const momentOfTime = ({ clock, zone }: Pick<FileTime, 'clock' | 'zone'>): number =>
  zone === UTC ? clock : momentOf(clock, zone);

/** The same time as the clocks of another one show it. */
export function inZoneOf({ isDay, zone }: FileTime, time: FileTime): number {
  return isDay || time.isDay || time.zone === zone ? time.clock : clockAt(momentOfTime(time), zone);
}

const UNITS = { W: 7 * 24 * 60 * 60, D: 24 * 60 * 60, H: 60 * 60, M: 60, S: 1 } as const;
const DURATION = /^\+?P(?:\d{1,6}[WD])*(?:T(?:\d{1,6}[HMS])+)?$/;

/** `PT1H30M`, in milliseconds. Undefined for one that is not read, or goes back. */
export function durationOf(value: string): number | undefined {
  const text = value.trim().toUpperCase();
  if (!DURATION.test(text)) {
    return undefined;
  }
  const seconds = [...text.matchAll(/(\d+)([WDHMS])/g)].reduce(
    (sum, [, many, unit]) => sum + Number(many) * UNITS[unit as keyof typeof UNITS],
    0,
  );
  return seconds * 1000;
}
