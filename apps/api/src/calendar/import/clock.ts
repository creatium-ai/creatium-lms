import { TimeZone } from '@open-lms/contracts';
import { WINDOWS_ZONES } from './windows-zones.js';

const DAY_MS = 24 * 60 * 60 * 1000;
/** `/freeassociation.sourceforge.net/Europe/Berlin`: some write who made the name before it. */
const AT_THE_END = /\/([A-Za-z]+\/[A-Za-z_]+)$/;

const known = (name: string | undefined): string | undefined =>
  name !== undefined && TimeZone.safeParse(name).success ? name : undefined;

/** The zone as the rest of the LMS names it, or nothing for one that only this file knows. */
export const zoneOf = (name: string): string | undefined =>
  WINDOWS_ZONES.get(name) ?? known(name) ?? known(AT_THE_END.exec(name)?.[1]);

function newFormat(timeZone: string): Intl.DateTimeFormat {
  const numeric = 'numeric';
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    ...{ year: numeric, month: numeric, day: numeric },
    ...{ hour: numeric, minute: numeric, second: numeric },
  });
}

/** How far the clocks of one zone are from UTC. Asking is slow, so each answer is kept. */
class Offsets {
  private readonly format: Intl.DateTimeFormat;
  private readonly asked = new Map<number, number>();

  constructor(timeZone: string) {
    this.format = newFormat(timeZone);
  }

  /** The same at both ends of a day in UTC is the same all day. */
  at(moment: number): number {
    const day = Math.floor(moment / DAY_MS) * DAY_MS;
    const offset = this.ask(day);
    return offset === this.ask(day + DAY_MS) ? offset : this.ask(moment);
  }

  private ask(moment: number): number {
    const before = this.asked.get(moment);
    if (before !== undefined) {
      return before;
    }
    const parts = this.format.formatToParts(moment);
    const part = (type: Intl.DateTimeFormatPartTypes): number =>
      Number(parts.find((one) => one.type === type)?.value);
    const day = Date.UTC(part('year'), part('month') - 1, part('day'));
    const clock = day + ((part('hour') * 60 + part('minute')) * 60 + part('second')) * 1000;
    // What is shown has no parts of a second.
    const offset = clock - Math.floor(moment / 1000) * 1000;
    this.asked.set(moment, offset);
    return offset;
  }
}

/** The time zones of one file. */
export class Zones {
  private readonly names = new Map<string, string | undefined>();
  private readonly offsets = new Map<string, Offsets>();

  /** `own` is for times that say no zone. */
  constructor(readonly own: string) {}

  named(name: string): string | undefined {
    if (!this.names.has(name)) {
      this.names.set(name, zoneOf(name));
    }
    return this.names.get(name);
  }

  /**
   * What the clocks of a zone show at a moment. It is kept as the moment when clocks in UTC show
   * the same, so that days and hours can be added to it with no thought of summer time.
   */
  clockAt(moment: number, timeZone: string): number {
    return moment + this.offsetsOf(timeZone).at(moment);
  }

  /**
   * The moment the clocks of a zone show this. Of an hour that comes twice it is the first one. In
   * an hour that is left out it is as if the clocks had not been changed yet (RFC 5545, 3.3.5).
   */
  momentOf(clock: number, timeZone: string): number {
    const offsets = this.offsetsOf(timeZone);
    // A day on each side has the offset before and after a change of the clocks.
    const before = clock - offsets.at(clock - DAY_MS);
    const after = clock - offsets.at(clock + DAY_MS);
    const found = [before, after].filter((moment) => moment + offsets.at(moment) === clock);
    return found.length > 0 ? Math.min(...found) : before;
  }

  private offsetsOf(timeZone: string): Offsets {
    // Names are the same in small and large letters.
    const name = timeZone.toLowerCase();
    const kept = this.offsets.get(name) ?? new Offsets(timeZone);
    this.offsets.set(name, kept);
    return kept;
  }
}
