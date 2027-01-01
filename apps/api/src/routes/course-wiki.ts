import {
  BrandPicture,
  CourseParams,
  CourseWiki,
  MyWikiAnswer,
  MyWikiQuery,
  PageDoc,
  WikiPictureParams,
} from '@open-lms/contracts';
import {
  type CourseWikiRow,
  type Database,
  findCourseWiki,
  findMyWiki,
  findMyWikiDate,
  findMyWikiPicture,
  startCourseWiki,
} from '@open-lms/db';
import { type Api } from '../http/route.js';
import { actorOf, refusalOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';
import { noSuchCourse } from './course-shapes.js';
import { answered } from './lesson-pages.js';

const ACCESS = 'courses.manage';
const PATH = '/courses/:courseId/wiki';
const policy = peoplePolicy(ACCESS);
type UseDb = () => Database;

function toAuthor({ pageId: id, ...page }: CourseWikiRow): CourseWiki {
  return { page: { id, ...page } };
}

/** Its words, saves and versions go through the routes of a lesson's page, by the id given here. */
function registerForAuthors(api: Api, db: UseDb): void {
  api.route({
    method: 'get',
    path: PATH,
    access: ACCESS,
    params: CourseParams,
    response: CourseWiki,
    errors: ['not_found'],
    handler: async ({ principal, params }) => {
      const key = { organisationId: principal.organisationId, courseId: params.courseId };
      const wiki = await findCourseWiki(db(), key);
      if (wiki === undefined) {
        throw noSuchCourse();
      }
      return wiki ? toAuthor(wiki) : { page: null };
    },
  });

  /** A course has one. Asked again, or by two at once, it answers the same page. */
  api.route({
    method: 'post',
    path: PATH,
    access: ACCESS,
    params: CourseParams,
    response: CourseWiki,
    errors: ['not_found'],
    handler: async ({ principal, requestId, params }) => {
      const actor = actorOf(principal, requestId);
      const result = await startCourseWiki(db(), actor, policy, params.courseId);
      if (result.status === 'not_found') {
        throw noSuchCourse();
      }
      if (result.status === 'not_allowed') {
        throw refusalOf(result.status);
      }
      return toAuthor(result.wiki);
    },
  });
}

function found<Page>(page: Page | undefined): Page {
  if (page === undefined) {
    throw noSuchCourse();
  }
  return page;
}

/** For as long as they have the course and it is published. There is no way to change it here. */
function registerForLearners(api: Api, db: UseDb): void {
  api.route({
    method: 'get',
    path: `/me${PATH}`,
    access: 'signed-in',
    params: CourseParams,
    query: MyWikiQuery,
    response: MyWikiAnswer,
    errors: ['not_found'],
    handler: async ({ principal, params, query }) => {
      const { organisationId, id: userId } = principal;
      const request = { organisationId, userId, courseId: params.courseId };
      if (query.only === 'date') {
        return { page: found(await findMyWikiDate(db(), request)) };
      }
      const page = found(await findMyWiki(db(), request));
      return { page: page && { ...page, doc: PageDoc.parse(page.doc) } };
    },
  });

  api.route({
    method: 'get',
    path: `/me${PATH}/pictures/:pictureId`,
    access: 'signed-in',
    params: WikiPictureParams,
    response: BrandPicture,
    errors: ['not_found'],
    handler: async ({ principal, params }) => {
      const { organisationId, id: userId } = principal;
      return answered(await findMyWikiPicture(db(), { organisationId, userId, ...params }));
    },
  });
}

export function registerCourseWikiRoutes(api: Api, db: UseDb): void {
  registerForAuthors(api, db);
  registerForLearners(api, db);
}
