import { sql, type SQL } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { type Database } from '../sign-in.js';
import {
  changeByFile,
  ChangedSince,
  giveCourses,
  type AssignByFileResult,
  type Assignment,
  type Decide,
} from './assign-by-file.js';
import { type PersonAndCourse } from './assign-file.js';
import { type KeptBy } from './enrolments.js';
import { latestOf, pairs } from './given-by-list.js';
import { rowsOf } from './raw.js';

/** A course that a person has by hand, as a list that no longer names them looks at it. */
export interface HandCourse extends PersonAndCourse {
  /** A list gave it, and nobody in the LMS has given it to them since. */
  byList: boolean;
  /** What still gives them the course once it is taken away. */
  keptBy: KeptBy | null;
}

/** What a list changes. No person and course is in both. */
export interface ListChanges {
  give: readonly Assignment[];
  take: readonly PersonAndCourse[];
}

/**
 * `cover`: the people of `asked` whom a rule or a learning path still gives the course once those
 * of `going` are taken away, and which of the two. A rule that follows a course in `going` counts
 * only when that one is kept itself. One that follows a course outside `asked` counts as it is now.
 */
const COVER = sql`
  links as materialized (
    select matches.user_id, matches.course_id, matches.source,
      case when matches.source = 'rule' and rule.kind = 'course' and rule.on_enrolled
        then rule.after_course_id end as follows
    from enrolment_rule_matches matches
    left join enrolment_rules rule on rule.id = matches.rule_id
    where matches.course_id in (select course_id from asked)
      and matches.user_id in (select user_id from asked)
  ), kept as (
    select links.user_id, links.course_id, links.source from links
    where not exists (select 1 from going
      where going.user_id = links.user_id and going.course_id = links.follows)
    union
    select links.user_id, links.course_id, links.source from kept
    join links on links.user_id = kept.user_id and links.follows = kept.course_id
  ), cover as materialized (
    select kept.user_id, kept.course_id,
      case when bool_or(kept.source = 'rule') then 'rule' else 'path' end as kept_by
    from kept group by kept.user_id, kept.course_id
  )`;

/**
 * Who gave each of these courses last: a list, or anyone in the LMS. The log says it. Without a
 * record it counts as given in the LMS, so a list never takes it away.
 */
export const handCourses = (
  db: Database | Transaction,
  organisationId: string,
  asked: readonly PersonAndCourse[],
): Promise<HandCourse[]> =>
  rowsOf<HandCourse>(
    db,
    sql`with recursive asked as (${pairs(asked)}),
        latest as materialized (${latestOf(organisationId)}),
        going as (
          select asked.user_id, asked.course_id from asked
          join latest on latest.user_id = asked.user_id
            and latest.course_id = asked.course_id::text and latest.by_list
        ), ${COVER}
        select asked.user_id::text as "userId", asked.course_id::text as "courseId",
          coalesce(latest.by_list, false) as "byList", cover.kept_by as "keptBy"
        from asked
        left join latest on latest.user_id = asked.user_id
          and latest.course_id = asked.course_id::text
        left join cover on cover.user_id = asked.user_id and cover.course_id = asked.course_id`,
  );

type Taken = PersonAndCourse & { keptBy: KeptBy | null };

/** What was given by hand goes, and a course that a rule or a path gives as well stays. */
const takeAway = (organisationId: string, take: readonly PersonAndCourse[]): SQL =>
  sql`with recursive asked as (${pairs(take)}), going as (select * from asked), ${COVER},
    standing as materialized (
      select held.id, held.user_id, held.course_id
      from asked
      join enrolments held on held.user_id = asked.user_id
        and held.course_id = asked.course_id
      where held.organisation_id = ${organisationId}
        and held.removed_at is null and held.by_hand
      order by held.user_id, held.course_id
      for update of held
    )
    update enrolments
    set by_hand = cover.kept_by is null, due_at = null,
      -- A course finished while this waited was finished before it was lost.
      removed_at = case when cover.kept_by is null
        then greatest(now(), enrolments.completed_at) end
    from standing
    left join cover on cover.user_id = standing.user_id
      and cover.course_id = standing.course_id
    where enrolments.id = standing.id
    returning enrolments.user_id::text as "userId", enrolments.course_id::text as "courseId",
      cover.kept_by as "keptBy"`;

/** As `removeEnrolment` does it for one. The row, its attempts and its completion stay. */
async function takeCourses(
  tx: Transaction,
  actor: PeopleActor,
  take: readonly PersonAndCourse[],
): Promise<void> {
  if (take.length === 0) {
    return;
  }
  const taken = await rowsOf<Taken>(tx, takeAway(actor.organisationId, take));
  if (taken.length !== take.length) {
    throw new ChangedSince();
  }
  await recordAudit(
    tx,
    actor,
    taken.map(({ userId, courseId, keptBy }) => ({
      action: 'enrolment.removed' as const,
      targetId: userId,
      details: { courseId, ...(keptBy && { keptBy }) },
    })),
  );
}

/** Makes every change of a list in one go, or none. */
export const changeByList = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  decide: Decide<ListChanges>,
): Promise<AssignByFileResult> =>
  changeByFile(db, actor, policy, {
    decide,
    save: async (tx, { give, take }) => {
      await giveCourses(tx, actor, give, { givenBy: 'list' });
      await takeCourses(tx, actor, take);
    },
  });
