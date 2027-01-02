import { eq, sql } from 'drizzle-orm';
import { notDeletedIn } from '../courses/not-deleted.js';
import { rowsOf } from '../courses/raw.js';
import { ltiSharedPeople as p } from '../schema.js';
import { type Database } from '../sign-in.js';

/** Longer than a whole round takes, so only what a server left when it stopped is sent again. */
const LEASE_MINUTES = 15;
const AT_ONCE = 50;
const DAY_MINUTES = 24 * 60;

/** A finished course whose score the other LMS does not have yet. */
export interface ScoreToSend {
  id: string;
  organisationId: string;
  courseId: string;
  enrolmentId: string;
  clientId: string;
  tokenUrl: string;
  /** Our key for this shared course, sealed. */
  kid: string;
  sealedPrivateKey: string;
  lineItem: string;
  subject: string;
  /** What the score is of. It differs once the person did more, or an admin marked it anew. */
  about: string;
}

/**
 * Takes the next scores to send. Another server passes over them for some minutes. Only of a
 * shared course whose admin lets scores be sent, and only once the person finished.
 */
export function takeLtiScores(db: Database): Promise<ScoreToSend[]> {
  return rowsOf<ScoreToSend>(
    db,
    sql`with due as (
        select p.id, e.id as enrolment_id, c.id as course_id, s.client_id, s.token_url,
          s.kid, s.sealed_private_key,
          concat_ws('/', extract(epoch from e.completed_at), (select
            extract(epoch from max(a.last_activity_at)) from attempts a
            where a.enrolment_id = e.id)) as about
        from lti_shared_people p
        join lti_shared_courses s on s.id = p.shared_course_id and s.removed_at is null
          and s.send_scores and s.issuer = p.issuer
        join organisations o on o.id = p.organisation_id and o.closed_at is null
        join courses c on c.id = s.course_id and ${notDeletedIn('c')}
        join enrolments e on e.user_id = p.user_id and e.course_id = c.id
          and e.removed_at is null and e.completed_at is not null
        where p.line_item is not null and coalesce(p.score_after, now()) <= now()
      ), taken as (
        select p.id from lti_shared_people p join due d on d.id = p.id
        where p.score_sent is distinct from d.about
        order by p.score_after nulls first, p.id limit ${AT_ONCE} for update of p skip locked
      )
      update lti_shared_people p
        set score_after = now() + make_interval(mins => ${LEASE_MINUTES})
      from due d, taken t where t.id = p.id and d.id = p.id
      returning p.id::text as "id", p.organisation_id::text as "organisationId",
        d.course_id::text as "courseId", d.enrolment_id::text as "enrolmentId",
        d.client_id as "clientId", d.token_url as "tokenUrl",
        d.kid::text as "kid", d.sealed_private_key as "sealedPrivateKey", p.line_item as "lineItem",
        p.subject, d.about`,
  );
}

export async function scoreArrived(db: Database, { id, about }: ScoreToSend): Promise<void> {
  await db
    .update(p)
    .set({ scoreSent: about, scoreFailures: 0, scoreAfter: null })
    .where(eq(p.id, id));
}

/** Later each time, and at most a day. */
export async function scoreFailed(db: Database, { id }: ScoreToSend): Promise<void> {
  const minutes = sql`least(power(2, least(${p.scoreFailures}, 12)), ${DAY_MINUTES})::int`;
  await db
    .update(p)
    .set({
      scoreFailures: sql`${p.scoreFailures} + 1`,
      scoreAfter: sql`now() + make_interval(mins => ${minutes})`,
    })
    .where(eq(p.id, id));
}
