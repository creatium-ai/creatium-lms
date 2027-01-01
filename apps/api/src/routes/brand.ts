import {
  Brand,
  BRAND_PICTURE_KINDS,
  BRAND_PICTURES,
  BrandColor,
  BrandLookChange,
  BrandPicture,
  DesktopChoice,
  LearnerThemeChoice,
  LearnerThemeId,
  type BrandPictureKind,
  type Permission,
  isUnnamedOrganisation,
} from '@open-lms/contracts';
import {
  findBrand,
  findBrandPicture,
  localCompanyFonts,
  removeBrandPicture,
  saveBrandLook,
  saveBrandPicture,
  SAMPLE_ORGANISATION_ID,
  showDesktopApp,
  saveLearnerTheme,
  type Database,
} from '@open-lms/db';
import { z } from 'zod';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { registerBrandFontRoutes } from './brand-fonts.js';
import { checkIcon, pictureOf, pictureUpload } from './picture.js';

const CHANGE: Permission = 'org.manage';
const LookQuery = z.strictObject({
  seenMainColor: BrandColor.optional(),
  seenAccentColor: BrandColor.optional(),
});
const IconQuery = z.strictObject({
  version: z
    .union([z.uuid(), z.literal('none')])
    .optional()
    .describe('The icon version from GET /me/brand. Send "none" if there is no icon.'),
});

function iconConflict(version?: string) {
  const reason = version
    ? 'The tab icon has changed.'
    : 'Changing the tab icon requires its version.';
  return new ApiError(
    'conflict',
    `${reason} Reload the page or read GET /me/brand before trying again.`,
    [
      {
        path: 'query.version',
        message: 'Send the icon version you saw, or "none" if there was no icon.',
      },
    ],
  );
}

/** Neither the first name of an install nor that of the sample data is a company's own. */
async function brandOf(db: Database, organisationId: string): Promise<Brand> {
  const brand = await findBrand(db, organisationId);
  const isNamed = organisationId !== SAMPLE_ORGANISATION_ID && !isUnnamedOrganisation(brand.name);
  return { ...brand, name: isNamed ? brand.name : null };
}

function registerReadRoutes(api: Api, db: () => Database): void {
  /** How the caller's organisation looks. */
  api.route({
    method: 'get',
    path: '/me/brand',
    access: 'signed-in',
    response: Brand,
    handler: ({ principal }) => brandOf(db(), principal.organisationId),
  });

  for (const kind of BRAND_PICTURE_KINDS) {
    /** The picture itself. */
    api.route({
      method: 'get',
      path: `/me/brand/${BRAND_PICTURES[kind]}`,
      access: 'signed-in',
      response: BrandPicture,
      errors: ['not_found'],
      handler: async ({ principal }) => {
        const row = await findBrandPicture(db(), principal.organisationId, kind);
        if (!row) {
          throw new ApiError('not_found', 'This organization has no picture of its own');
        }
        const { version, contentType, bytes } = row;
        return { version, contentType, data: bytes.toString('base64') };
      },
    });
  }
}

/** Sets or removes one picture, for the caller's organisation only. */
function registerPictureRoutes(
  api: Api,
  db: () => Database,
  kind: BrandPictureKind,
  path = `/admin/brand/${BRAND_PICTURES[kind]}`,
): void {
  const query = kind === 'icon' ? IconQuery : undefined;
  const upload = pictureUpload(db, kind);
  const common = { path, access: CHANGE, query, response: Brand } as const;
  api.route({
    ...common,
    method: 'put',
    ...upload,
    errors: kind === 'icon' ? [...upload.errors, 'conflict'] : upload.errors,
    handler: async ({ principal, requestId, body, query, log }) => {
      const picture = pictureOf(body);
      if (kind === 'icon') {
        await checkIcon(picture.bytes);
      }
      const actor = actorOf(principal, requestId);
      if (!(await saveBrandPicture(db(), actor, kind, picture, query?.version))) {
        throw iconConflict(query?.version);
      }
      log({ level: 'info', msg: 'brand picture saved', kind, byteSize: picture.bytes.length });
      return brandOf(db(), principal.organisationId);
    },
  });

  api.route({
    ...common,
    method: 'delete',
    errors: kind === 'icon' ? ['conflict'] : [],
    handler: async ({ principal, requestId, query, log }) => {
      if (!(await removeBrandPicture(db(), actorOf(principal, requestId), kind, query?.version))) {
        throw iconConflict(query?.version);
      }
      log({ level: 'info', msg: 'brand picture removed', kind });
      return brandOf(db(), principal.organisationId);
    },
  });
}

function registerThemeRoute(api: Api, db: () => Database): void {
  /** Picks the one theme that every learner of the caller's organization sees. */
  api.route({
    method: 'put',
    path: '/admin/brand/theme',
    access: CHANGE,
    query: z.strictObject({ seenTheme: LearnerThemeId.or(z.literal('none')).optional() }),
    body: LearnerThemeChoice,
    response: Brand,
    handler: async ({ principal, requestId, body, query, log }) => {
      const seen = query.seenTheme === 'none' ? null : query.seenTheme;
      if (!(await saveLearnerTheme(db(), actorOf(principal, requestId), body.theme, seen))) {
        throw new ApiError(
          'conflict',
          'The learner theme changed. Reload the page before trying again.',
        );
      }
      log({ level: 'info', msg: 'learner theme saved' });
      return brandOf(db(), principal.organisationId);
    },
  });
}

export function registerBrandRoutes(api: Api, db: () => Database): void {
  if (localCompanyFonts()) {
    registerBrandFontRoutes(api, db);
  }
  registerReadRoutes(api, db);
  registerThemeRoute(api, db);
  api.route({
    method: 'put',
    path: '/admin/desktop-app',
    access: 'platform.manage',
    body: DesktopChoice,
    response: Brand,
    handler: async ({ principal, requestId, body }) => {
      await showDesktopApp(db(), actorOf(principal, requestId), body.visible);
      return brandOf(db(), principal.organisationId);
    },
  });

  BRAND_PICTURE_KINDS.forEach((kind) => registerPictureRoutes(api, db, kind));
  // Older servers ignore the version on the original route.
  registerPictureRoutes(api, db, 'icon', '/admin/brand/v2/icon');

  /** Changes only the supplied colors, optionally checking what the editor saw. */
  api.route({
    method: 'put',
    path: '/admin/brand/look',
    access: CHANGE,
    query: LookQuery,
    body: BrandLookChange,
    response: Brand,
    handler: async ({ principal, requestId, body, query, log }) => {
      const saved = await saveBrandLook(db(), actorOf(principal, requestId), body, {
        mainColor: query.seenMainColor,
        accentColor: query.seenAccentColor,
      });
      if (!saved) {
        throw new ApiError('conflict', 'The colors changed. Reload the page before trying again.');
      }
      log({ level: 'info', msg: 'brand look saved' });
      return brandOf(db(), principal.organisationId);
    },
  });
}
