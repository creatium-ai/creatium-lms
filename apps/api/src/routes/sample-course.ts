import { Course } from '@open-lms/contracts';
import {
  addSampleCourse,
  type AuditActor,
  type Database,
  firstReadyCourse,
  giveReadyCourses,
  hasReadyCourses,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { type SampleCourses } from '../sample-courses/settings.js';
import { describeCourse } from './course-answers.js';

/** A page the web app ships. "entry" is a reserved company address, so no company can take it. */
const PAGE = '/entry/sample.html';

export interface SampleOptions {
  /** Where the built-in sample's page is. */
  webOrigin: string | undefined;
  /** The operator's own courses, in place of the built-in sample. */
  sampleCourses?: SampleCourses;
}

/**
 * A company is given its courses once. Here one is only opened, unless that did not happen yet.
 * Undefined when none of the courses is for this company: it must not learn that there are others.
 */
async function openReadyCourse(db: Database, actor: AuditActor, courses: SampleCourses) {
  await giveReadyCourses(db, actor, courses);
  const course = await firstReadyCourse(db, actor.organisationId, courses);
  if (!course && (await hasReadyCourses(db, actor.organisationId, courses))) {
    throw new ApiError(
      'conflict',
      'There is no ready-made course left to open. Create a course instead.',
    );
  }
  return course;
}

/** Answers the course to try: the first ready course, or the built-in sample, added when missing. */
export function registerSampleCourseRoute(
  api: Api,
  db: () => Database,
  { webOrigin, sampleCourses }: SampleOptions,
): void {
  api.route({
    method: 'post',
    path: '/courses/sample',
    access: 'courses.manage',
    response: Course,
    errors: ['conflict'],
    handler: async ({ principal, requestId }) => {
      const actor = actorOf(principal, requestId);
      const ready = sampleCourses && (await openReadyCourse(db(), actor, sampleCourses));
      if (ready) {
        return describeCourse(db(), ready);
      }
      if (webOrigin === undefined) {
        throw new ApiError(
          'conflict',
          'This install has not been told its web address (LMS_WEB_URL), so it has no sample course',
        );
      }
      return describeCourse(db(), await addSampleCourse(db(), actor, `${webOrigin}${PAGE}`));
    },
  });
}
