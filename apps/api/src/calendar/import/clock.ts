const DAY_MS = 24 * 60 * 60 * 1000;
const formats = new Map<string, Intl.DateTimeFormat>();

// Making one is slow, and a file asks for the same few zones very often.
function formatOf(timeZone: string): Intl.DateTimeFormat {
  const known = formats.get(timeZone);
  if (known) {
    return known;
  }
  const numeric = 'numeric';
  const made = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    ...{ year: numeric, month: numeric, day: numeric },
    ...{ hour: numeric, minute: numeric, second: numeric },
  });
  formats.set(timeZone, made);
  return made;
}

/**
 * What the clocks of a zone show at a moment. It is kept as the moment when clocks in UTC show the
 * same, so that days and hours can be added to it with no thought of summer time.
 */
export function clockAt(moment: number, timeZone: string): number {
  const parts = formatOf(timeZone).formatToParts(moment);
  const part = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((one) => one.type === type)?.value);
  const day = Date.UTC(part('year'), part('month') - 1, part('day'));
  return day + ((part('hour') * 60 + part('minute')) * 60 + part('second')) * 1000;
}

/**
 * The moment the clocks of a zone show this. Of an hour that comes twice it is the first one. In an
 * hour that is left out it is as if the clocks had not been changed yet (RFC 5545, 3.3.5).
 */
export function momentOf(clock: number, timeZone: string): number {
  // A day on each side has the offset before and after a change of the clocks.
  const offsetAt = (at: number): number => clockAt(at, timeZone) - at;
  const before = clock - offsetAt(clock - DAY_MS);
  const after = clock - offsetAt(clock + DAY_MS);
  const found = [before, after].filter((moment) => clockAt(moment, timeZone) === clock);
  return found.length > 0 ? Math.min(...found) : before;
}
