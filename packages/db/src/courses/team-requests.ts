import { sql, type SQL } from 'drizzle-orm';
import type { Transaction } from '../audit.js';
import { changeByHand, isBusy } from '../change-by-hand.js';
import { openOrganisation } from '../company-access.js';
import { lockPeople } from '../people/change.js';
import type { PeopleActor } from '../people/types.js';
import type { Database } from '../sign-in.js';
import { decide } from './answer-requests.js';
import { type CourseKey, holdCourse } from './join-rules.js';
import { REQUESTS_SHOWN } from './join-requests.js';
import { rowsOf, timeText } from './raw.js';
import { notDeletedIn } from './not-deleted.js';
import { managerOf } from './request-manager.js';
import { stillAsks } from './waitlist.js';

type Manager = Pick<PeopleActor, 'id' | 'organisationId'>;

export interface TeamRequest {
  id: string;
  name: string | null;
  email: string;
  /** What the course is called. */
  course: string;
  since: string;
}
export interface TeamRequests {
  total: number;
  requests: TeamRequest[];
}

/** The requests `r` that are for this person to answer. Nobody answers their own. */
const forThem = ({ id, organisationId }: Manager): SQL =>
  sql`r.organisation_id=${organisationId} and r.waiting_since is null and r.user_id<>${id}
    and ${managerOf}=${id}`;

/** What the people who report to this person ask for, the longest waiting first. */
export async function readTeamRequests(db: Database, manager: Manager): Promise<TeamRequests> {
  const rows = await rowsOf<TeamRequest & { total: number }>(
    db,
    sql`select r.id::text as id, p.display_name as name, p.email, c.title as course,
      ${timeText(sql`r.created_at`)} as since, (count(*) over ())::int as total
    from work_details team join course_requests r on r.user_id=team.user_id
      join users p on p.id=r.user_id join courses c on c.id=r.course_id
    where team.direct_manager_id=${manager.id} and ${forThem(manager)} and ${stillAsks}
      and ${notDeletedIn('c')} and ${openOrganisation(sql`r.organisation_id`)}
    order by r.created_at,r.id limit ${REQUESTS_SHOWN}`,
  );
  return { total: rows[0]?.total ?? 0, requests: rows.map(({ total: _total, ...row }) => row) };
}

export interface TeamAnswer {
  requestId: string;
  approve: boolean;
  reason?: string;
}
/** `gone`: answered, taken back, or never theirs to answer. Nothing was done. */
export type TeamAnswered = 'enrolled' | 'waitlisted' | 'declined' | 'gone' | 'not_allowed' | 'busy';

async function answerIn(
  tx: Transaction,
  actor: PeopleActor,
  { requestId, ...decision }: TeamAnswer,
): Promise<TeamAnswered> {
  const [me] = await lockPeople(tx, actor.organisationId, [actor.id]);
  if (me?.row.status !== 'active') {
    return 'not_allowed';
  }
  const mine = sql`r.id=${requestId} and ${forThem(actor)}`;
  const [found] = await rowsOf<Pick<CourseKey, 'courseId'>>(
    tx,
    sql`select r.course_id::text as "courseId" from course_requests r where ${mine}`,
  );
  const key = found && { ...found, organisationId: actor.organisationId };
  const course = key && (await holdCourse(tx, key));
  if (!course) {
    return 'gone';
  }
  // Asked again with the course held: two answers come one after the other, and the second finds
  // nothing. So does a manager who was changed meanwhile.
  const answering = { tx, actor, course: { ...key, ...course }, which: mine };
  const done = await decide(answering, { ...decision, from: 'requests', most: 1 });
  const settled = (['enrolled', 'waitlisted', 'declined'] as const).find((what) => done[what] > 0);
  return settled ?? 'gone';
}

/** The direct manager answers one request. It needs no role: the check is who reports to them. */
export const answerTeamRequest = (
  db: Database,
  actor: PeopleActor,
  answer: TeamAnswer,
): Promise<TeamAnswered> =>
  changeByHand(db, (tx) => answerIn(tx, actor, answer)).catch((error: unknown) => {
    if (isBusy(error)) {
      return 'busy';
    }
    throw error;
  });
