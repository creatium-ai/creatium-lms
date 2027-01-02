import {
  AddPageBody,
  BrandPicture,
  ItemPage,
  ItemParams,
  ItemPictureParams,
  LessonPage,
  LessonPicture,
  LessonPictureParams,
  PageDoc,
  type PageDoc as Doc,
  PageParams,
  pagePictures,
  PictureBody,
  SavedPage,
  SavePageBody,
} from '@open-lms/contracts';
import {
  addLessonPicture,
  addPage,
  checkCompanyStorage,
  type Database,
  findLessonPicture,
  findMyItemPage,
  findMyLessonPicture,
  findPage,
  type LessonPictureRow,
  savePage,
  type SavePageResult,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { pictureOf } from './picture.js';

const ACCESS = 'courses.manage';
const PAGES = '/lesson-pages';
const PICTURES = '/lesson-pictures';

export const noSuchPage = (): ApiError => new ApiError('not_found', 'There is no such page');

const REFUSALS: Record<Exclude<SavePageResult['status'], 'saved'>, () => ApiError> = {
  not_found: noSuchPage,
  no_such_picture: () =>
    new ApiError('validation_failed', 'Some of the input is not valid', [
      { path: 'body.doc', message: 'A picture in it is not there' },
    ]),
  book: () =>
    new ApiError('validation_failed', 'A plain page cannot replace a book. Keep the chapters.'),
  changed: () =>
    new ApiError('page_changed', 'Someone else changed this page, so nothing was saved'),
  live: () =>
    new ApiError('conflict', 'The course is published or the lesson was removed. Save a new page.'),
};

export const written = (doc: Doc) => ({ doc, pictureIds: pagePictures(doc) });

export function saved(result: SavePageResult): SavedPage {
  if (result.status !== 'saved') {
    throw REFUSALS[result.status]();
  }
  return result.page;
}

export function answered(row: LessonPictureRow | undefined): BrandPicture {
  if (!row) {
    throw new ApiError('not_found', 'There is no such picture');
  }
  const { id: version, contentType, bytes } = row;
  return { version, contentType, data: bytes.toString('base64') };
}

function registerPages(api: Api, db: () => Database): void {
  /** Keeps what someone began to write. A lesson has it once an item names it. */
  api.route({
    method: 'post',
    path: PAGES,
    access: ACCESS,
    body: AddPageBody,
    response: SavedPage,
    status: 201,
    handler: async ({ principal, body }) =>
      saved(await addPage(db(), principal.organisationId, written(body.doc), principal.id)),
  });

  api.route({
    method: 'get',
    path: `${PAGES}/:pageId`,
    access: ACCESS,
    params: PageParams,
    response: LessonPage,
    errors: ['not_found'],
    handler: async ({ principal, params }) => {
      const page = await findPage(db(), principal.organisationId, params.pageId);
      if (!page) {
        throw noSuchPage();
      }
      return { ...page, doc: PageDoc.parse(page.doc) };
    },
  });
}

function registerSave(api: Api, db: () => Database): void {
  /** Writes over a page. One that learners are reading is refused. */
  api.route({
    method: 'put',
    path: `${PAGES}/:pageId`,
    access: ACCESS,
    params: PageParams,
    body: SavePageBody,
    response: SavedPage,
    errors: ['not_found', 'page_changed', 'conflict'],
    handler: async ({ principal, params, body }) => {
      const page = { id: params.pageId, revision: body.revision, keepPrevious: body.keepPrevious };
      return saved(
        await savePage(db(), principal.organisationId, page, written(body.doc), principal.id),
      );
    },
  });
}

/** The pictures of pages. Like a course's picture, each is made small before it is sent. */
function registerPictures(api: Api, db: () => Database): void {
  api.route({
    method: 'post',
    path: PICTURES,
    access: ACCESS,
    body: PictureBody,
    response: LessonPicture,
    status: 201,
    errors: ['company_storage_limit'],
    beforeBody: ({ organisationId }) => checkCompanyStorage(db(), organisationId, 1),
    handler: async ({ principal, body, log }) => {
      const picture = pictureOf(body);
      const id = await addLessonPicture(db(), principal.organisationId, picture);
      log({ level: 'info', msg: 'lesson picture saved', byteSize: picture.bytes.length });
      return { id };
    },
  });

  api.route({
    method: 'get',
    path: `${PICTURES}/:pictureId`,
    access: ACCESS,
    params: LessonPictureParams,
    response: BrandPicture,
    errors: ['not_found'],
    handler: async ({ principal, params }) =>
      answered(await findLessonPicture(db(), principal.organisationId, params.pictureId)),
  });
}

/** For a learner: only a picture in a page of one of their courses. */
function registerItemPicture(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: '/me/courses/:courseId/items/:itemId/pictures/:pictureId',
    access: 'signed-in',
    params: ItemPictureParams,
    response: BrandPicture,
    errors: ['not_found'],
    handler: async ({ principal, params }) => {
      const { organisationId, id: userId } = principal;
      return answered(await findMyLessonPicture(db(), { organisationId, userId, ...params }));
    },
  });
}

/** For a learner: the words around a package. They are there before the package is started. */
function registerItemPage(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: '/me/courses/:courseId/items/:itemId/page',
    access: 'signed-in',
    params: ItemParams,
    response: ItemPage,
    errors: ['not_found'],
    handler: async ({ principal, params }) => {
      const { organisationId, id: userId } = principal;
      const page = await findMyItemPage(db(), { organisationId, userId, ...params });
      if (!page) {
        throw noSuchPage();
      }
      return { page: PageDoc.parse(page.doc) };
    },
  });
}

/** The pages people write as lessons, and the pictures in them. */
export function registerLessonPageRoutes(api: Api, db: () => Database): void {
  registerPages(api, db);
  registerSave(api, db);
  registerPictures(api, db);
  registerItemPicture(api, db);
  registerItemPage(api, db);
}
