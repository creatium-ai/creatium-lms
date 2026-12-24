import {
  Brand,
  BrandLook,
  BrandPicture,
  LearnerThemeChoice,
  type Permission,
} from '@open-lms/contracts';
import {
  findBrand,
  findBrandPicture,
  removeBrandPicture,
  saveBrandLook,
  saveBrandPicture,
  saveLearnerTheme,
  type BrandPictureKind,
  type Database,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { pictureOf, pictureUpload } from './picture.js';

const CHANGE: Permission = 'org.manage';
const KINDS: readonly BrandPictureKind[] = ['logo', 'background'];

function registerReadRoutes(api: Api, db: () => Database): void {
  /** How the caller's organisation looks. */
  api.route({
    method: 'get',
    path: '/me/brand',
    access: 'signed-in',
    response: Brand,
    handler: ({ principal }) => findBrand(db(), principal.organisationId),
  });

  for (const kind of KINDS) {
    /** The picture itself. */
    api.route({
      method: 'get',
      path: `/me/brand/${kind}`,
      access: 'signed-in',
      response: BrandPicture,
      errors: ['not_found'],
      handler: async ({ principal }) => {
        const row = await findBrandPicture(db(), principal.organisationId, kind);
        if (!row) {
          throw new ApiError('not_found', 'This organisation has no picture of its own');
        }
        const { version, contentType, bytes } = row;
        return { version, contentType, data: bytes.toString('base64') };
      },
    });
  }
}

/** Sets or removes one picture, for the caller's organisation only. */
function registerPictureRoutes(api: Api, db: () => Database, kind: BrandPictureKind): void {
  const path = `/admin/brand/${kind}`;
  api.route({
    method: 'put',
    path,
    access: CHANGE,
    ...pictureUpload(db, kind),
    response: Brand,
    handler: async ({ principal, requestId, body, log }) => {
      const picture = pictureOf(body);
      await saveBrandPicture(db(), actorOf(principal, requestId), kind, picture);
      log({ level: 'info', msg: 'brand picture saved', kind, byteSize: picture.bytes.length });
      return findBrand(db(), principal.organisationId);
    },
  });

  api.route({
    method: 'delete',
    path,
    access: CHANGE,
    response: Brand,
    handler: async ({ principal, requestId, log }) => {
      await removeBrandPicture(db(), actorOf(principal, requestId), kind);
      log({ level: 'info', msg: 'brand picture removed', kind });
      return findBrand(db(), principal.organisationId);
    },
  });
}

function registerThemeRoute(api: Api, db: () => Database): void {
  /** Picks the one theme that every learner of the caller's organization sees. */
  api.route({
    method: 'put',
    path: '/admin/brand/theme',
    access: CHANGE,
    body: LearnerThemeChoice,
    response: Brand,
    handler: async ({ principal, requestId, body, log }) => {
      await saveLearnerTheme(db(), actorOf(principal, requestId), body.theme);
      log({ level: 'info', msg: 'learner theme saved' });
      return findBrand(db(), principal.organisationId);
    },
  });
}

export function registerBrandRoutes(api: Api, db: () => Database): void {
  registerReadRoutes(api, db);
  registerThemeRoute(api, db);
  KINDS.forEach((kind) => registerPictureRoutes(api, db, kind));

  /** Sets the theme, colors and font. */
  api.route({
    method: 'put',
    path: '/admin/brand/look',
    access: CHANGE,
    body: BrandLook,
    response: Brand,
    handler: async ({ principal, requestId, body, log }) => {
      await saveBrandLook(db(), actorOf(principal, requestId), body);
      log({ level: 'info', msg: 'brand look saved' });
      return findBrand(db(), principal.organisationId);
    },
  });
}
