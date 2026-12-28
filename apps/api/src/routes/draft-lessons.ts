import {
  AddedPageLesson,
  ChangedLesson,
  ChangedPage,
  CourseParams,
  DraftLessonBody,
  DraftLessonParams,
  DraftLinkBody,
  DraftPageBody,
  DraftPageLessonBody,
  DraftPageParams,
} from '@open-lms/contracts';
import { type Api } from '../http/route.js';
import { type Answer, orWaits } from './draft-answers.js';
import {
  addLinkLessonTool,
  addPageLessonTool,
  changeLessonTool,
  updatePageLessonTool,
} from './draft-tools.js';

const ACCESS = 'courses.manage';
const DRAFT = '/courses/:courseId/draft';
const OF_LESSONS = [
  'not_found',
  'conflict',
  'modules_changed',
  'module_full',
  'course_full',
] as const;

function registerPageLesson(api: Api, answer: Answer): void {
  api.route({
    method: 'post',
    path: `${DRAFT}/page-lessons`,
    access: ACCESS,
    params: CourseParams,
    body: DraftPageLessonBody,
    response: orWaits(AddedPageLesson),
    errors: OF_LESSONS,
    mcp: addPageLessonTool,
    handler: (input) =>
      answer(input, { kind: 'new_page_lesson', params: input.params, body: input.body }),
  });
}

function registerLinkLesson(api: Api, answer: Answer): void {
  api.route({
    method: 'post',
    path: `${DRAFT}/link-lessons`,
    access: ACCESS,
    params: CourseParams,
    body: DraftLinkBody,
    response: orWaits(ChangedLesson),
    errors: OF_LESSONS,
    mcp: addLinkLessonTool,
    handler: (input) =>
      answer(input, { kind: 'new_link_lesson', params: input.params, body: input.body }),
  });
}

function registerLesson(api: Api, answer: Answer): void {
  api.route({
    method: 'post',
    path: `${DRAFT}/lessons/:lessonId`,
    access: ACCESS,
    params: DraftLessonParams,
    body: DraftLessonBody,
    response: orWaits(ChangedLesson),
    errors: OF_LESSONS,
    mcp: changeLessonTool,
    handler: (input) => answer(input, { kind: 'lesson', params: input.params, body: input.body }),
  });
}

function registerPage(api: Api, answer: Answer): void {
  api.route({
    method: 'post',
    path: `${DRAFT}/pages/:pageId`,
    access: ACCESS,
    params: DraftPageParams,
    body: DraftPageBody,
    response: orWaits(ChangedPage),
    errors: ['not_found', 'conflict', 'page_changed'],
    mcp: updatePageLessonTool,
    handler: (input) => answer(input, { kind: 'page', params: input.params, body: input.body }),
  });
}

/** The lessons of a course that isn't published, and the pages in them. */
export function registerDraftLessons(api: Api, answer: Answer): void {
  registerPageLesson(api, answer);
  registerLinkLesson(api, answer);
  registerLesson(api, answer);
  registerPage(api, answer);
}
