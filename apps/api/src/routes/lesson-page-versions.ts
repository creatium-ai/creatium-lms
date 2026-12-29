import {
  PageDocInput,
  PageParams,
  PageVersion,
  PageVersionParams,
  PageVersions,
  RestorePageBody,
  SavedPage,
} from '@open-lms/contracts';
import { type Database, findPageVersion, pageVersions, savePage } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { noSuchPage, saved, written } from './lesson-pages.js';

const access = 'courses.manage';
const path = '/lesson-pages/:pageId/versions';
const one = path + '/:versionId';

function readForRestore(doc: unknown) {
  const input = PageDocInput.safeParse(doc);
  if (!input.success) {
    // Not "conflict": that means learners are reading the page, and a copy of it would help.
    PageVersion.parse({ doc });
    throw new ApiError(
      'validation_failed',
      'This version no longer meets the rules for saving a page',
    );
  }
  return written(input.data);
}

function registerRestore(api: Api, db: () => Database): void {
  api.route({
    method: 'post',
    path: one + '/restore',
    access,
    params: PageVersionParams,
    body: RestorePageBody,
    response: SavedPage,
    errors: ['not_found', 'page_changed', 'conflict'],
    handler: async ({ principal, params, body }) => {
      const page = { id: params.pageId, revision: body.revision };
      const restore = { versionId: params.versionId, read: readForRestore };
      return saved(await savePage(db(), principal.organisationId, page, restore, principal.id));
    },
  });
}

export function registerPageVersions(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path,
    access,
    params: PageParams,
    response: PageVersions,
    errors: ['not_found'],
    handler: async ({ principal, params }) => {
      const versions = await pageVersions(db(), principal.organisationId, params.pageId);
      if (!versions) {
        throw noSuchPage();
      }
      return { versions };
    },
  });
  api.route({
    method: 'get',
    path: one,
    access,
    params: PageVersionParams,
    response: PageVersion,
    errors: ['not_found'],
    handler: async ({ principal, params }) => {
      const { pageId, versionId } = params;
      const doc = await findPageVersion(db(), principal.organisationId, pageId, versionId);
      if (!doc) {
        throw noSuchPage();
      }
      return PageVersion.parse({ doc });
    },
  });
  registerRestore(api, db);
}
