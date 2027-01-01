import { linkLimits, type LinkLimits } from '../http/link-limits.js';

const MINUTE_MS = 60_000;
/** A calendar app asks a few times a day, and a person may have several. */
const READS = { most: 60, windowMs: 60 * MINUTE_MS };
/** Generous: a calendar service asks for many people from one address, also for links turned off. */
const MISSES = { most: 300, windowMs: 15 * MINUTE_MS };

/** Counted by the key's digest and by network. */
export const calendarLimits = (now?: () => number): LinkLimits =>
  linkLimits({ reads: READS, misses: MISSES }, now);
export type CalendarLimits = LinkLimits;
