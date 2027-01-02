// A course made of modules, answered the way the contract says: its outline, and opening one item.
import type {
  CourseContent,
  ItemLaunchResponse,
  LaunchResponse,
  MyItem,
  MyOutline,
} from '@open-lms/contracts';
import { itemsOf, type MockEnrolment } from './courses.ts';
import {
  attemptOf,
  completionOf,
  accessOf,
  courseRefusal,
  coverOf,
  launchFound,
  NOT_FOUND,
  objectivesOf,
  refuse,
  stateOf,
  videoBefore,
  type Answer,
} from './learning.ts';
import { opensAfter } from './lesson-order.ts';
import { pathDayOf } from './my-paths.ts';
import type { Session } from './sessions.ts';

const linkShown = (content: CourseContent): Pick<MyItem, 'activity' | 'openIn'> =>
  content.kind === 'link' ? { activity: content.activity, openIn: content.openIn } : {};

const hasRules = (course: MockEnrolment): boolean =>
  course.course.prerequisite === true ||
  itemsOf(course).some((item) => item.course.waitsFor !== undefined);

function toItem(course: MockEnrolment, enrolment: MockEnrolment): MyItem {
  const { id, title, description, content } = enrolment.course;
  const completion = completionOf(content);
  if (content === null || completion === null) {
    throw new Error('an item always holds something');
  }
  const after = opensAfter(course, id);
  return {
    ...(hasRules(course) && { hasPrerequisites: true }),
    ...(after && { opensAfter: after }),
    id,
    title,
    description,
    ...(enrolment.course.optional && { optional: true }),
    kind: content.kind,
    durationSeconds: content.kind === 'video' ? content.durationSeconds : null,
    linkHost: content.kind === 'link' ? new URL(content.url).hostname : null,
    ...linkShown(content),
    completion,
    ...videoBefore(enrolment),
    state: stateOf(enrolment),
    attempt: attemptOf(enrolment),
  };
}

const byCourse = (session: Session, courseId: string): MockEnrolment | undefined =>
  session.enrolments.find((enrolment) => enrolment.course.id === courseId);

export function readOutline(session: Session, courseId: string): Answer {
  const found = byCourse(session, courseId);
  // As the API does: a course taken offline can still be read by whoever completed it.
  // And one whose access ended is listed with its lessons, which no longer open.
  const stillTheirs =
    found !== undefined && !found.removed && (found.completedAt !== null || accessOf(found).ended);
  const refused = stillTheirs ? null : courseRefusal(found, courseId);
  if (refused || !found?.modules) {
    return refused ?? NOT_FOUND;
  }
  if (session.failOutlines > 0) {
    session.failOutlines -= 1;
    return { ok: false, failure: { status: 500, code: 'internal' } };
  }
  const items = itemsOf(found).filter((item) => !item.course.optional);
  const state = stateOf(found);
  const body: MyOutline = {
    courseId,
    title: found.course.title,
    objectives: objectivesOf(found.course),
    ...coverOf(found.course),
    state,
    renewing: found.renewing,
    completedAt: found.completedAt,
    completedByHand: found.completedByHand,
    completedDay: found.completedDay,
    dueAt: found.dueAt,
    ...pathDayOf(session, found),
    ...accessOf(found),
    itemCounts: {
      total: items.length,
      completed: items.filter((item) => item.completedAt !== null).length,
    },
    attempt: attemptOf(found),
    modules: found.modules.map(({ id, title, items: held }) => ({
      id,
      title,
      items: held.map((item) => toItem(found, item)),
    })),
  };
  return { ok: true, body };
}

/** What an item holds, for a learner who may open it. Reading a file starts nothing. */
export function contentToRead(
  session: Session | null,
  courseId: string,
  itemId: string,
): CourseContent | null {
  const course = session ? byCourse(session, courseId) : undefined;
  const item = course && itemsOf(course).find((held) => held.course.id === itemId);
  const isClosed = !course || courseRefusal(course) !== null || opensAfter(course, itemId);
  return isClosed || !item ? null : item.course.content;
}

/** A written lesson in short, for a learner who may open it. */
export function explainItem(session: Session, courseId: string, itemId: string): Answer {
  const isPage = contentToRead(session, courseId, itemId)?.kind === 'page';
  return isPage && session.explains
    ? { ok: true, body: { paragraphs: ['It is about trees.', 'Leaves, needles and bark differ.'] } }
    : NOT_FOUND;
}

export function launchItem(session: Session, courseId: string, itemId: string): Answer {
  const course = byCourse(session, courseId);
  const refused = courseRefusal(course, courseId);
  const item = course && itemsOf(course).find((held) => held.course.id === itemId);
  if (refused || !course || !item) {
    return refused ?? NOT_FOUND;
  }
  if (opensAfter(course, itemId)) {
    return refuse(409, 'opens_after');
  }
  const answer = launchFound(session, item);
  if (!answer.ok) {
    return answer;
  }
  const { id, title } = item.course;
  const body: ItemLaunchResponse = {
    ...(answer.body as LaunchResponse),
    course: { id: courseId, title: course.course.title },
    item: { id, title },
  };
  return { ok: true, body };
}
