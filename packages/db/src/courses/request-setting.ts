import { and, eq, ne } from 'drizzle-orm';
import { recordAudit } from '../audit.js';
import { changeByHand, isBusy } from '../change-by-hand.js';
import { openScene } from '../people/change.js';
import type { PeopleActor, PeoplePolicy } from '../people/types.js';
import { organisations } from '../schema.js';
import type { Database } from '../sign-in.js';

/** Whether a request for a course goes to the direct manager of the person who asks. */
export async function managersAnswerRequests(db: Database, organisationId: string) {
  const [row] = await db
    .select({ on: organisations.requestsToManager })
    .from(organisations)
    .where(eq(organisations.id, organisationId));
  return row?.on ?? false;
}

export type TurnRequestsResult = 'saved' | 'not_allowed' | 'busy';

/** Counts for the requests there are as well. Saving what is there already records nothing. */
export function letManagersAnswer(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  on: boolean,
): Promise<TurnRequestsResult> {
  const change = changeByHand<TurnRequestsResult>(db, async (tx) => {
    if (!(await openScene(tx, actor, policy))) {
      return 'not_allowed';
    }
    const { organisationId } = actor;
    const changed = await tx
      .update(organisations)
      .set({ requestsToManager: on })
      .where(and(eq(organisations.id, organisationId), ne(organisations.requestsToManager, on)))
      .returning({ id: organisations.id });
    if (changed.length > 0) {
      await recordAudit(tx, actor, {
        action: 'organisation.course_requests_changed',
        targetId: organisationId,
        details: { managersAnswer: on ? 'on' : 'off' },
      });
    }
    return 'saved';
  });
  return change.catch((error: unknown) => {
    if (isBusy(error)) {
      return 'busy';
    }
    throw error;
  });
}
