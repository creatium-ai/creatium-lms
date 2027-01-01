// The learning log route of the mock API, as the real one (apps/api/src/routes/learning-log.ts).
// Its steps are read from the enrollments, so it agrees with the reports of the same courses.
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  LearningLogQuery,
  type LearningLogEvent,
  type LearningLogKind,
  type LearningLogPage,
} from '@open-lms/contracts';
import { courseFailureNow, courseNow, enrolmentsSeen } from './admin-courses.ts';
import { failure, type Answer } from './answers.ts';
import type { Enrolled } from './courses-data.ts';
import { personaFailure, send, tokenOf, whoCalls } from './people.ts';
import { UNREACHABLE } from './personas.ts';
import { progressReach } from './progress-reach.ts';

const ID_DIGITS = 12;
const idOf = (number: number) =>
  `aaaa1111-0000-4000-8000-${String(number).padStart(ID_DIGITS, '0')}`;

function stepsOf(token: string, row: Enrolled): Omit<LearningLogEvent, 'id'>[] {
  const course = courseNow(token, row.courseId);
  if (!course || !row.attempt) {
    return [];
  }
  const { userId, displayName, email, attempt } = row;
  const step = (kind: LearningLogKind, at: string) => ({
    at,
    kind,
    person: { id: userId, displayName, email },
    course: { id: course.id, title: course.title },
    lesson: null,
  });
  return [
    step('started', attempt.startedAt),
    ...(row.completedAt ? [step('course_completed', row.completedAt)] : []),
  ];
}

const isIn = ({ from, to }: LearningLogQuery, { at }: { at: string }): boolean =>
  (from === undefined || Date.parse(at) >= Date.parse(from)) &&
  (to === undefined || Date.parse(at) < Date.parse(to));

function page(token: string, url: URL): Answer {
  const query = LearningLogQuery.safeParse(Object.fromEntries(url.searchParams));
  if (!query.success) {
    const details = query.error.issues.map(({ path, message }) => ({
      path: ['query', ...path].join('.'),
      message,
    }));
    return failure('validation_failed', details);
  }
  const { personId, courseId, kind, limit, cursor = '0' } = query.data;
  const found = enrolmentsSeen(token)
    .flatMap((row) => stepsOf(token, row))
    .map((step, number) => ({ id: idOf(number), ...step }))
    .filter(
      (step) =>
        (personId ?? step.person.id) === step.person.id &&
        (courseId ?? step.course.id) === step.course.id &&
        (kind ?? step.kind) === step.kind &&
        isIn(query.data, step),
    )
    .sort((one, other) => other.at.localeCompare(one.at) || other.id.localeCompare(one.id));
  const end = Number(cursor) + limit;
  const body: LearningLogPage = {
    items: found.slice(Number(cursor), end),
    nextCursor: end < found.length ? String(end) : null,
  };
  return { status: 200, body };
}

export function answerLearningLog(req: IncomingMessage, res: ServerResponse, url: URL): void {
  const caller = whoCalls(req);
  if (tokenOf(req).startsWith(UNREACHABLE)) {
    req.socket.destroy();
  } else if ('status' in caller) {
    send(res, personaFailure(caller));
  } else {
    const { token } = caller;
    const refused = courseFailureNow(token) ?? (progressReach(token) ? null : failure('forbidden'));
    send(res, refused ?? page(token, url));
  }
}
