import { RenameCategoryBody, RenamedCategory } from '@open-lms/contracts';
import { renameCourseCategory, type Database, type RenameCategoryResult } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';

type Renamed = Extract<RenameCategoryResult, { status: 'renamed' }>;

const REFUSED = {
  not_found: () => new ApiError('not_found', 'No course has this category'),
  in_use: () =>
    new ApiError('conflict', 'This name is in use. Send `merge` to make the two one category.', [
      { path: 'body.to', message: 'In use' },
    ]),
} satisfies Record<Exclude<RenameCategoryResult['status'], 'renamed'>, () => ApiError>;

function renamed(result: RenameCategoryResult): Renamed {
  if (result.status !== 'renamed') {
    throw REFUSED[result.status]();
  }
  return result;
}

/** A category is a word on its courses, so a new name is written on each of them. */
export function registerCategoryName(api: Api, db: () => Database): void {
  api.route({
    method: 'patch',
    path: '/course-categories',
    access: 'courses.manage',
    body: RenameCategoryBody,
    response: RenamedCategory,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, body, log }) => {
      const result = await renameCourseCategory(db(), actorOf(principal, requestId), body);
      const { category, courses, merged } = renamed(result);
      const { organisationId } = principal;
      // Without the names: they are the company's own words.
      log({ level: 'info', msg: 'course category renamed', organisationId, courses, merged });
      return { category, courses, merged };
    },
  });
}
