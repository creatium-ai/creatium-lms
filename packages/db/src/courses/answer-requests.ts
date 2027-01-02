import { sql, type SQL } from 'drizzle-orm';
import { recordAudit, type AuditActor, type AuditEvent, type Transaction } from '../audit.js';
import { changeByHand, isBusy } from '../change-by-hand.js';
import { openScene, stillAllowed } from '../people/change.js';
import type { PeopleActor, PeoplePolicy } from '../people/types.js';
import type { Database } from '../sign-in.js';
import { NOTICES, tellPeople } from './join-notices.js';
import { holdCourse } from './join-rules.js';
import { rowsOf } from './raw.js';
import {
  enrolAsked,
  fillPlaces,
  freeOf,
  type HeldCourse,
  readPlaces,
  stillAsks,
} from './waitlist.js';

export interface RequestsAnswer {
  courseId: string;
  ids: readonly string[];
  /** Which list they were seen in. One that moved to the other since is left alone. */
  from: 'requests' | 'waitlist';
  approve: boolean;
  reason?: string;
}

/** `gone`: answered by somebody else, taken back, or over. Nothing was done about those. */
export interface RequestsAnswered {
  enrolled: number;
  waitlisted: number;
  declined: number;
  gone: number;
}

const eventsOf = (
  action: 'enrolment.added' | 'enrolment.waitlisted' | 'enrolment.declined',
  people: readonly string[],
  { courseId }: HeldCourse,
): AuditEvent[] => people.map((targetId) => ({ action, targetId, details: { courseId } }));

/** What is decided, without where the requests were seen. */
type Decision = Pick<RequestsAnswer, 'approve' | 'from' | 'reason'> & { most: number };

export interface Answering {
  tx: Transaction;
  actor: AuditActor;
  course: HeldCourse;
  which: SQL;
}

async function decline({ tx, actor, course, which }: Answering, answer: Decision) {
  const gone = await rowsOf<{ id: string }>(
    tx,
    sql`delete from course_requests r where ${which} and ${stillAsks}
      returning r.user_id::text as id`,
  );
  const people = gone.map(({ id }) => id);
  await recordAudit(tx, actor, eventsOf('enrolment.declined', people, course));
  const notice = answer.from === 'requests' ? NOTICES.declined : NOTICES.offWaitlist;
  await tellPeople(tx, course, people, notice, answer.reason);
  return { enrolled: 0, waitlisted: 0, declined: people.length };
}

async function enrolSome({ tx, actor, course, which }: Answering, limit: number) {
  const people = limit > 0 ? await enrolAsked(tx, which, limit) : [];
  await recordAudit(tx, actor, eventsOf('enrolment.added', people, course));
  await tellPeople(tx, course, people, NOTICES.approved);
  return people.length;
}

/** Who was approved while there was no place waits for one, in the order they asked. */
async function sendToWait({ tx, actor, course, which }: Answering) {
  const moved = await rowsOf<{ id: string }>(
    tx,
    sql`update course_requests r set waiting_since=now.at
      from (select clock_timestamp() as at) now where ${which} and ${stillAsks}
      returning r.user_id::text as id`,
  );
  const people = moved.map(({ id }) => id);
  await recordAudit(tx, actor, eventsOf('enrolment.waitlisted', people, course));
  await tellPeople(tx, course, people, NOTICES.approvedToWait);
  return people.length;
}

/** From the waitlist an admin gives the course although it is full. They chose that person. */
async function approve(answering: Answering, { from, most }: Decision) {
  const { tx, course } = answering;
  if (from === 'waitlist') {
    return { enrolled: await enrolSome(answering, most), waitlisted: 0, declined: 0 };
  }
  await fillPlaces(tx, course);
  const free = freeOf(await readPlaces(tx, course.courseId)) ?? most;
  const enrolled = await enrolSome(answering, Math.min(free, most));
  return { enrolled, waitlisted: await sendToWait(answering), declined: 0 };
}

/** Approves or declines the requests `which` picks, at most `most`. The caller holds the course. */
export const decide = (answering: Answering, decision: Decision) =>
  decision.approve ? approve(answering, decision) : decline(answering, decision);

/**
 * Answers people who asked for a course. The course is held, so two admins who answer the same
 * request do so one after the other, and the second finds it gone.
 */
export async function answerRequests(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  answer: RequestsAnswer,
): Promise<RequestsAnswered | 'not_allowed' | 'not_found' | 'busy'> {
  const key = { courseId: answer.courseId, organisationId: actor.organisationId };
  try {
    return await changeByHand(db, async (tx) => {
      const scene = await openScene(tx, actor, policy);
      const held = scene && (await holdCourse(tx, key));
      if (held === null) {
        return 'not_found';
      }
      // Once more, now that the company is held: a role may be gone since.
      if (!scene || !held || !(await stillAllowed(scene))) {
        return 'not_allowed';
      }
      const waits = answer.from === 'waitlist' ? sql`not null` : sql`null`;
      const which = sql`r.course_id=${key.courseId} and r.waiting_since is ${waits}
        and r.id = any(${sql.param([...answer.ids])}::uuid[])`;
      const answering = { tx, actor, course: { ...key, ...held }, which };
      const done = await decide(answering, { ...answer, most: answer.ids.length });
      const settled = done.enrolled + done.waitlisted + done.declined;
      return { ...done, gone: new Set(answer.ids).size - settled };
    });
  } catch (error) {
    if (isBusy(error)) {
      return 'busy';
    }
    throw error;
  }
}
