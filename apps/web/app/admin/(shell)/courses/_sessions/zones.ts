const MINUTE = 60_000;
const UTC = 'UTC';
/** The form of a field for a date and time: "2027-05-04T10:00". */
const LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

/** What the clocks in a zone show at a moment, as a field holds it. */
export function localOf(moment: number | string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(moment));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((one) => one.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`;
}

const asUtc = (local: string): number => Date.parse(`${local}:00Z`);

/**
 * The moment the clocks in a zone show this, or null where they never do: an hour is left out when
 * summer time begins. Of an hour that comes twice it is the first.
 */
export function momentOf(local: string, timeZone: string): string | null {
  if (!LOCAL.test(local) || Number.isNaN(asUtc(local))) {
    return null;
  }
  const wanted = asUtc(local);
  const ahead = (moment: number) => asUtc(localOf(moment, timeZone)) - wanted;
  // A day on each side has the offset before and after a change of the clocks.
  const day = 24 * 60 * MINUTE;
  const offsets = [wanted - day, wanted + day].map((at) => asUtc(localOf(at, timeZone)) - at);
  const found = offsets.map((offset) => wanted - offset).filter((moment) => ahead(moment) === 0);
  return found.length > 0 ? new Date(Math.min(...found)).toISOString() : null;
}

/** The same clock time, later by so many minutes. */
export const laterBy = (local: string, minutes: number): string =>
  LOCAL.test(local) && !Number.isNaN(asUtc(local))
    ? localOf(asUtc(local) + minutes * MINUTE, UTC)
    : '';

/** Every zone this browser knows, and the ones that have to be there. */
export const zoneOptions = (...needed: string[]) =>
  [...new Set([...needed, UTC, ...Intl.supportedValuesOf('timeZone')])]
    .sort((one, other) => one.localeCompare(other, 'en'))
    .map((value) => ({ value, label: value.replaceAll('_', ' ') }));
