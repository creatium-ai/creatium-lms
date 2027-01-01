import { z } from 'zod';

/** The longest relative due date, in days. */
export const MAX_DUE_DAYS = 3650;

const FIRST_YEAR = 2000;
const LAST_YEAR = 2999;

/** The years every day that somebody chooses can have, whatever its offset says. */
export function hasUsualYear(at: string): boolean {
  const year = new Date(at).getUTCFullYear();
  return year >= FIRST_YEAR && year <= LAST_YEAR;
}
export const USUAL_YEARS = `between the years ${FIRST_YEAR} and ${LAST_YEAR}`;

// The database and the pages ordered by due date take these years.
const instantOf = (what: string) =>
  z.iso.datetime({ offset: true }).refine(hasUsualYear, `${what} has to be ${USUAL_YEARS}`);

/** The moment a day ends, as every page and email shows it: in UTC. `day` is "2027-01-14". */
export const endOfDay = (day: string): string => `${day}T23:59:59.000Z`;

const DueInstant = instantOf('The due date');

/** The instant a person's access to a course ends. */
export const AccessEnd = instantOf('The day access ends');

/** The instant a code to join a course stops working. */
export const JoinCodeEnd = instantOf('The last day of the code');

const NoDue = z.strictObject({ kind: z.literal('none') });
const FixedDue = z.strictObject({ kind: z.literal('fixed'), at: DueInstant });

/**
 * `fixed`: one instant for everyone, with its offset, kept in UTC; it must be later than now.
 * `relative`: this many days of 24 hours after each person is given the path or course.
 */
export const DueDate = z.discriminatedUnion('kind', [
  NoDue,
  FixedDue,
  z.strictObject({
    kind: z.literal('relative'),
    days: z.number().int().min(1).max(MAX_DUE_DAYS),
  }),
]);
export type DueDate = z.infer<typeof DueDate>;

/**
 * Another due date for many people. `dueWas` is the one the sender saw, so that a newer one is not
 * undone unseen. Left out, the due date is saved over whatever is there.
 */
export const ChangeDueBody = z.strictObject({ due: DueDate, dueWas: DueDate.optional() });

const DueSeen = z
  .string()
  .max(128)
  .transform((value, context): unknown => {
    try {
      return JSON.parse(value) as unknown;
    } catch {
      context.addIssue({ code: 'custom', message: 'Send a JSON due date' });
      return z.NEVER;
    }
  })
  .pipe(DueDate);

/** `dueWas` is the JSON due date last seen, or absent for callers that do not check it. */
export const DeleteAssignmentDueQuery = z.object({ dueWas: DueSeen.optional() });

/** For one person assigned by hand: a day, or none. */
export const OwnDueDate = z.discriminatedUnion('kind', [NoDue, FixedDue]);
export type OwnDueDate = z.infer<typeof OwnDueDate>;
