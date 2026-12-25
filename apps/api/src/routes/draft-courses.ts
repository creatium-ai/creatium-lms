import { DraftCourse, DraftCourseBody } from '@open-lms/contracts';
import { createCourse, type Database } from '@open-lms/db';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';

const DESCRIPTION = `Creates an empty course in the LMS as an unpublished draft: a title, and
optionally a description and learning objectives. It has no lessons or video, and no learner can see
it. Use it only when the person asks for a new course to be started in the LMS, and confirm the title
with them first. Calling it twice makes two courses. A person adds the content, then checks and
publishes it in the LMS under Courses: you cannot publish or assign it.`.replaceAll('\n', ' ');

/** The one change an assistant can make: a course that nobody but its managers can see. */
export function registerDraftCourses(api: Api, db: () => Database): void {
  api.route({
    method: 'post',
    path: '/courses/drafts',
    access: 'courses.manage',
    body: DraftCourseBody,
    response: DraftCourse,
    status: 201,
    mcp: { name: 'create_draft_course', description: DESCRIPTION, writes: true },
    handler: async ({ principal, requestId, body }) => {
      const course = await createCourse(db(), actorOf(principal, requestId), {
        title: body.title,
        description: body.description || null,
        objectives: body.objectives,
        category: null,
        content: null,
      });
      if (!course) {
        throw new Error('a course without content was refused');
      }
      return { id: course.id, title: course.title, status: 'draft' as const };
    },
  });
}
