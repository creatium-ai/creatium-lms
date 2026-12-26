import {
  CourseCategoryList,
  CourseCategoryQuery,
  CourseList,
  CourseListQuery,
  SECTION_COURSES,
} from '@open-lms/contracts';
import { type Database, listCourseCategories } from '@open-lms/db';
import { type Api } from '../http/route.js';
import { registerCategoryName } from './category-name.js';
import { describeCategories } from './course-answers.js';
import { askedBy, coursePage } from './course-page.js';
import { listManagedCoursesTool } from './managed-course-tools.js';

const ACCESS = 'courses.manage';

function registerList(api: Api, db: () => Database, webOrigin: string | undefined): void {
  api.route({
    method: 'get',
    path: '/courses',
    access: ACCESS,
    query: CourseListQuery,
    response: CourseList,
    mcp: listManagedCoursesTool(webOrigin),
    handler: ({ principal, query }) =>
      coursePage(db(), principal.organisationId, askedBy(principal.id, query)),
  });
}

function registerCategories(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: '/course-categories',
    access: ACCESS,
    query: CourseCategoryQuery,
    response: CourseCategoryList,
    handler: async ({ principal: { organisationId }, query: { single } }) => {
      const found = await listCourseCategories(db(), organisationId, SECTION_COURSES, single);
      return { items: await describeCategories(db(), organisationId, found) };
    },
  });
}

/** The courses of the organisation as a list, and by category, which can get another name. */
export function registerCourseLists(
  api: Api,
  db: () => Database,
  webOrigin: string | undefined,
): void {
  registerList(api, db, webOrigin);
  registerCategories(api, db);
  registerCategoryName(api, db);
}
