import {
  GIVE_COURSES_CHANGED_SINCE,
  type GiveCoursesBody,
  type GiveCoursesResponse,
} from '@open-lms/contracts';
import { assignByFile, keepFromLists, type Database, type PeopleActor } from '@open-lms/db';
import { refusalsWith, RULES } from '../assign-file/save.js';
import { ApiError } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { weighChoice, type Weighed } from './weigh.js';

const REFUSALS = refusalsWith(() => {
  const message = 'People or courses changed since they were counted, so nothing was saved.';
  return new ApiError('conflict', `${message} Count again.`, [
    { path: GIVE_COURSES_CHANGED_SINCE, message },
  ]);
});

/** Gives every person every course they do not have, in one go, or nothing. */
export async function saveChoice(
  { db, log }: { db: Database; log: Log },
  actor: PeopleActor,
  { seen, ...body }: GiveCoursesBody,
): Promise<GiveCoursesResponse> {
  const { organisationId } = actor;
  let weighed: Weighed | undefined;
  const { status } = await assignByFile(
    db,
    actor,
    RULES,
    async (tx) => {
      weighed = await weighChoice(tx, organisationId, body);
      if (weighed.answer.seen !== seen) {
        return 'changed_since';
      }
      await keepFromLists(tx, actor, weighed.kept);
      return weighed.given;
    },
    (given) => ({
      action: 'enrolment.several_added',
      targetId: organisationId,
      details: {
        people: String(new Set(given.map(({ userId }) => userId)).size),
        courses: String(new Set(given.map(({ courseId }) => courseId)).size),
        enrolments: String(given.length),
      },
    }),
  );
  if (status !== 'assigned' || !weighed) {
    throw REFUSALS[status === 'assigned' ? 'changed_since' : status]();
  }
  const answer = { given: weighed.answer.new, existing: weighed.answer.existing };
  log({ level: 'info', msg: 'several courses given', ...answer });
  return answer;
}
