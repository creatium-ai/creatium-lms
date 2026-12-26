import { type Column, sql } from 'drizzle-orm';
import { type EnrolmentKey } from './enrolment-page.js';

/** At most this many go in one run of a clean-up. What is left waits for the next one. */
export const A_RUN = 500;

/** Told of one that could not be removed. It is tried again in the next run. */
export type OnFailed<T> = (one: T, error: unknown) => void;

/** One to remove, and where it stands in the list. */
interface Found<T> extends EnrolmentKey {
  one: T;
}

/** The rows behind the last one that was read, for a list by this time and then by id. */
export const isAfter = (time: Column, id: Column, after: EnrolmentKey | undefined) =>
  after && sql`(${time}, ${id}) > (${after.at}::timestamptz, ${after.id}::uuid)`;

/** All of a list, read in parts. One that stays is passed, so it keeps nobody behind it waiting. */
export async function* allOf<T>(
  read: (limit: number, after?: EnrolmentKey) => Promise<Found<T>[]>,
  batch: number,
): AsyncGenerator<T> {
  let found: Found<T>[] = [];
  do {
    found = await read(batch, found.at(-1));
    yield* found.map(({ one }) => one);
  } while (found.length === batch);
}

/**
 * Removes each on its own, so one that fails does not stop the others, until this many went.
 * Answers how many did.
 */
export async function oneByOne<T>(
  all: AsyncIterable<T> | Iterable<T>,
  remove: (one: T) => Promise<boolean>,
  onFailed: OnFailed<T>,
  limit: number,
): Promise<number> {
  let removed = 0;
  for await (const one of all) {
    try {
      removed += (await remove(one)) ? 1 : 0;
    } catch (error) {
      onFailed(one, error);
    }
    if (removed === limit) {
      break;
    }
  }
  return removed;
}
