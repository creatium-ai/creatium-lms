import { ApiError } from '../errors.js';

const readAgain = (what: string, tool: string): string =>
  `Someone changed ${what} after you read it, so nothing was saved. Read it again with ${tool} and start from there`;

/** Told from every other refusal: a change to a published course can wait for a person. */
export class CourseIsPublished extends ApiError {
  constructor() {
    super(
      'conflict',
      'This course is published and people may be learning from it, so nothing was saved. Only a person can change it, in the LMS',
    );
  }
}

/** What an assistant is told, so it can tell the person or try again the right way. */
export const REFUSALS = {
  published: () => new CourseIsPublished(),
  detailsChanged: () =>
    new ApiError('conflict', readAgain('the details of this course', 'get_course_content')),
  modulesChanged: () =>
    new ApiError('modules_changed', readAgain('this course', 'get_course_content')),
  pageChanged: () => new ApiError('page_changed', readAgain('this page', 'get_lesson_page')),
  noModule: () => new ApiError('not_found', 'There is no such module in this course'),
  noLesson: () => new ApiError('not_found', 'There is no such lesson in this course'),
  noPage: () => new ApiError('not_found', 'There is no such page in this course'),
  onlyThere: () =>
    new ApiError(
      'conflict',
      'This has something that can only be changed in the LMS, so nothing was saved',
    ),
};

/** Text that a lesson page does not take, with a line for each thing that does not fit. */
export const doesNotFit = (messages: readonly string[]): ApiError =>
  new ApiError(
    'validation_failed',
    'The text does not fit a lesson page, so nothing was saved',
    messages.map((message) => ({ path: 'markdown', message })),
  );
