import { type Transaction } from '../audit.js';
import { type Database } from '../sign-in.js';

/** The caller saw a draft, and learners would get the change at once by now. Nothing was saved. */
export interface PublishedMeanwhile {
  status: 'published_meanwhile';
}

class WentLive extends Error {}

/** A change that learners get at once is refused when its caller saw a draft. Not known: it goes. */
export function refuseUnseen(goesLive: boolean, wasPublished: boolean | undefined): void {
  if (goesLive && wasPublished === false) {
    throw new WentLive();
  }
}

/** Runs a change of a course in a transaction. Nothing of it stays when `refuseUnseen` refuses. */
export async function unlessLive<Result>(
  db: Database,
  change: (tx: Transaction) => Promise<Result>,
): Promise<Result | PublishedMeanwhile> {
  try {
    return await db.transaction(change);
  } catch (fault) {
    if (fault instanceof WentLive) {
      return { status: 'published_meanwhile' };
    }
    throw fault;
  }
}
