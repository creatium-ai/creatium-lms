import { and, eq, inArray, sql } from 'drizzle-orm';
import { enrolments, users } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { type UnitScope } from '../../unit-scope.js';
import { enrolledIn } from '../course-scope.js';
import { countedInReports } from '../progress-counts.js';
import { rowsOf } from '../raw.js';
import { type NotYet } from './rows.js';

/** Someone in the gradebook. */
export interface PersonInBook {
  enrolmentId: string;
  userId: string;
}

/** Where one person is in one lesson they opened, as `findLessonToCorrect` says it of one. */
export interface ScorePlace {
  enrolmentId: string;
  /** The course's own id for one without lessons. */
  lessonId: string;
  attemptId: string;
  notYet: NotYet | null;
  /** How many corrections there are, and the score of the newest. Null when it was taken back. */
  corrections: number;
  corrected: number | null;
}

/** Those of these people whom the gradebook of this reader has. */
export const peopleInBook = async (
  db: Database,
  { scope, courseId }: { scope: UnitScope; courseId: string },
  userIds: readonly string[],
): Promise<PersonInBook[]> =>
  userIds.length === 0
    ? []
    : db
        .select({ enrolmentId: enrolments.id, userId: enrolments.userId })
        .from(enrolments)
        .innerJoin(users, eq(users.id, enrolments.userId))
        .where(
          and(
            eq(enrolments.courseId, courseId),
            eq(enrolments.organisationId, scope.organisationId),
            inArray(enrolments.userId, [...userIds]),
            countedInReports,
            enrolledIn(scope),
          ),
        );

/** Every lesson these people opened: the newest attempt at each, and what was corrected of it. */
export const placesOf = (
  db: Database,
  organisationId: string,
  enrolmentIds: readonly string[],
): Promise<ScorePlace[]> =>
  rowsOf<ScorePlace>(
    db,
    sql`select distinct on (a.enrolment_id, coalesce(a.item_id, a.past_item_id))
          a.enrolment_id::text as "enrolmentId", a.id::text as "attemptId",
          coalesce(a.item_id, a.past_item_id, e.course_id)::text as "lessonId",
          case
            when a.number < 0 then 'not_started'
            when i.kind = 'assignment' and (select
              coalesce(h.decision, case when h.peers_done_at is not null then 'accept' end)
              from hand_ins h
              where h.attempt_id = a.id order by h.number desc limit 1)
              is distinct from 'accept' then 'not_accepted'
          end as "notYet",
          coalesce(g.number, 0) as "corrections", g.score as "corrected"
        from attempts a
        join enrolments e on e.id = a.enrolment_id
        left join course_items i on i.id = coalesce(a.item_id, a.past_item_id)
        left join lateral (select c.number, c.score from grade_corrections c
          where c.attempt_id = a.id order by c.number desc limit 1) g on true
        where a.enrolment_id = any(${sql.param([...enrolmentIds])}::uuid[])
          and e.organisation_id = ${organisationId}
        order by a.enrolment_id, coalesce(a.item_id, a.past_item_id), a.number desc`,
  );
