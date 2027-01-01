import {
  ASSIGN_FILE_LIMITS,
  IMPORT_CHANGED_SINCE,
  type AssignFileQuery,
  type AssignFileResponse,
} from '@open-lms/contracts';
import {
  assignByFile,
  courseEmailsOn,
  keepFromLists,
  type AssignByFileResult,
  type Database,
  type PeopleActor,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type RawBody } from '../http/raw-body.js';
import { type Log } from '../http/request-context.js';
import { refusalOf } from '../people/answer.js';
import { readUpload } from '../people/import/body.js';
import { peoplePolicy } from '../people/policy.js';
import { assignmentsOf, isAllThere, keptOf, seenKey } from './assignments.js';
import { type Judged } from './judge.js';
import { readFile } from './lines.js';
import { countsOf, weighLines } from './weigh.js';

export const RULES = peoplePolicy('enrolments.manage');

function changedSince(): ApiError {
  const message = 'Something the file names was changed since the check, so nothing was saved.';
  return new ApiError('conflict', `${message} Check the file again.`, [
    { path: IMPORT_CHANGED_SINCE, message },
  ]);
}

type Refusals = Record<Exclude<AssignByFileResult['status'], 'assigned'>, () => ApiError>;

/** Why nothing was assigned. What changed since the check is for the caller to say. */
export const refusalsWith = (changed: () => ApiError): Refusals => ({
  not_allowed: () => refusalOf('not_allowed'),
  changed_since: changed,
  busy: () =>
    new ApiError(
      'conflict',
      'Another change is being made right now. Nothing was saved. Try again.',
    ),
});
/** Why nothing of a file was saved. */
export const REFUSALS = refusalsWith(changedSince);

interface Asked extends AssignFileQuery {
  actor: PeopleActor;
}

/**
 * Assigns every good line of the file in one go, or none. Sent again it finds nothing left to do,
 * so a lost answer can be asked for once more.
 */
export async function saveAssignFile(
  { db, log }: { db: Database; log: Log },
  { actor, seen }: Asked,
  raw: RawBody,
): Promise<AssignFileResponse> {
  const bytes = await readUpload(raw, ASSIGN_FILE_LIMITS.bytes);
  const file = readFile(bytes);
  let judged: Judged[] = [];
  const { status } = await assignByFile(db, actor, RULES, async (tx) => {
    judged = await weighLines(tx, actor.organisationId, file);
    const given = assignmentsOf(judged);
    const isAsSeen =
      given.length === 0
        ? isAllThere(bytes, judged, seen)
        : seenKey(bytes, judged, await courseEmailsOn(tx, actor.organisationId)) === seen;
    if (!isAsSeen) {
      return 'changed_since';
    }
    await keepFromLists(tx, actor, keptOf(judged));
    return given;
  });
  if (status !== 'assigned') {
    throw REFUSALS[status]();
  }
  const { new: added, returns: returned, also, existing, refused } = countsOf(judged);
  const answer = { assigned: added, returned, also, existing, leftOut: refused };
  log({ level: 'info', msg: 'courses assigned by a file', ...answer });
  return answer;
}
