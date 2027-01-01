import { sql, type SQL } from 'drizzle-orm';
import { nobodyIn } from '../audit-actor.js';
import { recordAudit, type Transaction } from '../audit.js';
import { stillOpen } from '../courses/access.js';
import { isForThem } from '../courses/items/for-people.js';
import { isShown } from '../courses/items/shown.js';
import { notDeletedIn } from '../courses/not-deleted.js';
import { type LtiRoster } from '../schema/lti-tools.js';
import { type Database } from '../sign-in.js';
import { type AuthenticatedLaunch } from './launch-auth.js';
import { rowsIn } from './launches.js';
import { type ToolScope } from './line-items.js';

type Person = Pick<AuthenticatedLaunch, 'displayName' | 'email' | 'givenName' | 'familyName'>;

export interface RosterPerson extends Person {
  subject: string;
}

export interface RosterAsk {
  courseId: string;
  /** Only when this lesson, or the course that is the tool, is one the tool opens there. */
  resourceLinkId?: string;
  /** The last enrolment of the page before. */
  after?: string;
  limit: number;
  /** Of the request, for the audit log. */
  requestId: string | null;
}

export type RosterPage =
  | {
      status: 'found';
      title: string;
      roster: LtiRoster;
      people: RosterPerson[];
      /** The last enrolment of this page, when there are more. */
      next?: string;
    }
  /** No admin lets this tool read it. */
  | { status: 'off' }
  /** Not a course learners can open this tool in, or not of this organisation. */
  | { status: 'not_found' };

const isAsked = (id: SQL, { resourceLinkId }: RosterAsk): SQL =>
  resourceLinkId === undefined ? sql`true` : sql`${id}::text = ${resourceLinkId}`;

/** Whether the tool `t` opens in the course `c`: as the course, or in a lesson that `also` holds for. */
const opensIn = (ask: RosterAsk, also: SQL = sql`true`): SQL => sql`(
  (c.lti_tool_id = t.id and ${isAsked(sql`c.id`, ask)}) or exists (
    select 1 from course_items i where i.course_id = c.id and i.lti_tool_id = t.id
      and ${isShown()} and ${isAsked(sql`i.id`, ask)} and ${also}))`;

/** The course, only while it is published and a learner can open the tool in it. */
async function courseFor(tx: Transaction, scope: ToolScope, ask: RosterAsk) {
  const [course] = await rowsIn<{ title: string }>(
    tx,
    sql`select c.title as "title" from courses c
        join lti_tools t on t.id = ${scope.toolId} and t.organisation_id = c.organisation_id
        where c.id = ${ask.courseId} and c.organisation_id = ${scope.organisationId}
          and c.published and ${notDeletedIn('c')}
          and ${opensIn(ask)}`,
  );
  return course;
}

// The people who can open it now: a launch asks the same of one of them. Nobody else is named, as
// when its lesson opens for a group only.
const peopleIn = (tx: Transaction, scope: ToolScope, ask: RosterAsk) =>
  rowsIn<Person & { id: string; userId: string }>(
    tx,
    sql`select e.id::text as "id", u.id::text as "userId", u.display_name as "displayName",
          u.email as "email", u.scim_name->>'givenName' as "givenName",
          u.scim_name->>'familyName' as "familyName"
        from enrolments e
        join users u on u.id = e.user_id and u.organisation_id = e.organisation_id
        join courses c on c.id = e.course_id
        join lti_tools t on t.id = ${scope.toolId} and t.organisation_id = c.organisation_id
        where e.course_id = ${ask.courseId} and e.organisation_id = ${scope.organisationId}
          and e.removed_at is null and ${stillOpen()} and u.status = 'active'
          and ${opensIn(ask, isForThem(sql`i`, sql`e`))}
          and ${ask.after === undefined ? sql`true` : sql`e.id > ${ask.after}::uuid`}
        order by e.id limit ${ask.limit + 1}`,
  );

/** The id this tool knows each person by. Someone who never opened it gets theirs here. */
async function subjectsOf(tx: Transaction, { toolId, organisationId }: ToolScope, ids: string[]) {
  const those = sql`any(${sql.param(ids)}::uuid[])`;
  await tx.execute(sql`insert into lti_subjects (tool_id, user_id, organisation_id)
    select ${toolId}::uuid, u.id, u.organisation_id from users u
    where u.id = ${those} and u.organisation_id = ${organisationId} order by u.id
    on conflict (tool_id, user_id) do nothing`);
  const rows = await rowsIn<{ userId: string; subject: string }>(
    tx,
    sql`select user_id::text as "userId", subject::text as "subject" from lti_subjects
        where tool_id = ${toolId} and organisation_id = ${organisationId} and user_id = ${those}`,
  );
  return new Map(rows.map(({ userId, subject }) => [userId, subject]));
}

const ACTION = 'lti_tool.roster_read';

// A tool may ask every few minutes. One record a day for each course says as much.
async function recordRead(tx: Transaction, scope: ToolScope, ask: RosterAsk): Promise<void> {
  const { courseId, requestId } = ask;
  const today = await rowsIn(
    tx,
    sql`select 1 from audit_events where organisation_id = ${scope.organisationId}
          and target_type = 'lti_tool' and target_id = ${scope.toolId} and action = ${ACTION}
          and details->>'courseId' = ${courseId} and created_at > now() - interval '1 day' limit 1`,
  );
  if (today.length === 0) {
    const nobody = { ...nobodyIn(scope.organisationId), requestId };
    const event = { action: ACTION, targetId: scope.toolId, details: { courseId } } as const;
    await recordAudit(tx, nobody, event);
  }
}

/**
 * A page of who is in a course this tool is used in. What the admin chose is read again for every
 * page, and held to the end, so turning it off stops the next page too.
 */
export function readLtiRoster(db: Database, scope: ToolScope, ask: RosterAsk): Promise<RosterPage> {
  return db.transaction(async (tx) => {
    const [tool] = await rowsIn<{ roster: LtiRoster }>(
      tx,
      sql`select roster as "roster" from lti_tools where id = ${scope.toolId}
            and organisation_id = ${scope.organisationId} and removed_at is null for share`,
    );
    if (!tool || tool.roster === 'off') {
      return { status: 'off' };
    }
    const course = await courseFor(tx, scope, ask);
    if (!course) {
      return { status: 'not_found' };
    }
    const found = await peopleIn(tx, scope, ask);
    const page = found.slice(0, ask.limit);
    const subjects = await subjectsOf(
      tx,
      scope,
      page.map(({ userId }) => userId),
    );
    await recordRead(tx, scope, ask);
    const people = page.flatMap(({ id: _enrolment, userId, ...person }) => {
      const subject = subjects.get(userId);
      return subject ? [{ ...person, subject }] : [];
    });
    const next = found.length > ask.limit ? page.at(-1)?.id : undefined;
    return { status: 'found', title: course.title, roster: tool.roster, people, next };
  });
}
