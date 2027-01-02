import {
  ENROLMENT_LIST_LIMITS,
  type AssignFileQuery,
  type EnrolmentListResponse,
} from '@open-lms/contracts';
import { changeByList, courseEmailsOn, type Database, type PeopleActor } from '@open-lms/db';
import { REFUSALS } from '../assign-file/save.js';
import { type RawBody } from '../http/raw-body.js';
import { type Log } from '../http/request-context.js';
import { readUpload } from '../people/import/body.js';
import { peoplePolicy } from '../people/policy.js';
import { changesOf, isAllSo, isNothing, listKey } from './changes.js';
import { readList } from './read.js';
import { countsOf, weighList, type Weighed } from './weigh.js';

const RULES = peoplePolicy('enrolments.manage');

interface Asked extends AssignFileQuery {
  actor: PeopleActor;
}

/**
 * Makes every change of the list in one go, or none. Sent again it finds nothing left to do, so a
 * lost answer can be asked for once more.
 */
export async function saveList(
  { db, log }: { db: Database; log: Log },
  { actor, seen }: Asked,
  raw: RawBody,
): Promise<EnrolmentListResponse> {
  const { organisationId } = actor;
  const bytes = await readUpload(raw, ENROLMENT_LIST_LIMITS.bytes);
  const file = readList(bytes);
  let weighed: Weighed[] = [];
  const { status } = await changeByList(db, actor, RULES, async (tx) => {
    weighed = await weighList(tx, organisationId, file);
    const changes = changesOf(weighed);
    const isAsSeen = isNothing(changes)
      ? isAllSo(bytes, weighed, seen)
      : listKey(bytes, weighed, await courseEmailsOn(tx, organisationId)) === seen;
    return isAsSeen ? changes : 'changed_since';
  });
  if (status !== 'assigned') {
    throw REFUSALS[status]();
  }
  const counts = countsOf(weighed);
  const answer = {
    given: counts.new + counts.returns + counts.also,
    taken: counts.removes,
    unchanged: counts.existing + counts.held + counts.gone,
    stays: counts.stays,
    leftOut: counts.refused,
  };
  log({ level: 'info', msg: 'courses changed by a list', ...answer });
  return answer;
}
