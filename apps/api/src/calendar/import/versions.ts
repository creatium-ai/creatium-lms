import { first, textOf, type Properties } from './lines.js';
import { isTime, momentOfTime, timeOf } from './times.js';

/** What the file says of an event, or of one time of a series that has words of its own. */
export interface Told {
  uid: string;
  /** Which time of a series. Empty for the event itself. */
  part: string;
  event: Properties;
  /** The times of this series that the file says again, with other words or at another time. */
  replaced: ReadonlySet<string>;
}

interface Names {
  ownZone: string;
  short: (words: string) => string;
  partOf: (moment: number) => string;
}

const numberOf = (event: Properties): number =>
  Number.parseInt(textOf(first(event, 'SEQUENCE')), 10) || 0;

/** The events of a file by their names. Of several versions of one, the newest counts. */
export class Versions {
  /** Of these something is said that is not read. */
  readonly unsure = new Set<string>();
  private readonly events = new Map<string, Map<string, Properties>>();

  constructor(
    events: readonly Properties[],
    private readonly names: Names,
  ) {
    events.forEach((event) => this.add(event));
  }

  uids(): string[] {
    return [...this.events.keys()];
  }

  all(): Told[] {
    return [...this.events].flatMap(([uid, parts]) => {
      const replaced = new Set([...parts.keys()].filter((part) => part !== ''));
      return [...parts].map(([part, event]) => ({ uid, part, event, replaced }));
    });
  }

  private add(event: Properties): void {
    const uid = this.uidOf(event);
    const parts = this.events.get(uid) ?? new Map<string, Properties>();
    this.events.set(uid, parts);
    const part = this.partOf(event);
    if (part === undefined) {
      this.unsure.add(uid);
      return;
    }
    const known = parts.get(part);
    if (!known || numberOf(event) >= numberOf(known)) {
      parts.set(part, event);
    }
  }

  /** One without a name is known by its title and its start. */
  private uidOf(event: Properties): string {
    const uid = textOf(first(event, 'UID')).trim();
    const words = [first(event, 'SUMMARY')?.value, first(event, 'DTSTART')?.value];
    return this.names.short(uid === '' ? JSON.stringify(words) : uid);
  }

  /** Undefined for a time that is not read, or one that stands for all after it, too. */
  private partOf(event: Properties): string | undefined {
    const at = first(event, 'RECURRENCE-ID');
    if (!at) {
      return '';
    }
    const time = timeOf(at.value, at.params.TZID, this.names.ownZone);
    return isTime(time) && at.params.RANGE === undefined
      ? this.names.partOf(momentOfTime(time))
      : undefined;
  }
}
