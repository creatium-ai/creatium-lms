import { BadgePageKey, BrandPicture, PublicBadge } from '@open-lms/contracts';
import {
  findBadgePage,
  findBadgePicture,
  findBrandPicture,
  type BadgePageRow,
  type Database,
} from '@open-lms/db';
import { z } from 'zod';
import { ApiError } from '../errors.js';
import { linkLimits } from '../http/link-limits.js';
import { type Api } from '../http/route.js';
import { answerPicture } from './badge-pictures.js';
import { brandOf } from './brand.js';

const MINUTE_MS = 60_000;
/** A page is three reads, and a link that is passed on is opened by many people at once. */
const READS = { most: 1200, windowMs: 10 * MINUTE_MS };
const MISSES = { most: 60, windowMs: 10 * MINUTE_MS };

const read = {
  method: 'get',
  // Public because anybody may open the page: the key in the address is the credential.
  access: 'public',
  // Turned off, it is gone at once.
  cacheControl: 'private, no-store',
  // Checked in the handler, so that a malformed key gets the same answer as an unknown one.
  params: z.object({ key: z.string() }),
  errors: ['not_found', 'too_many_requests'],
} as const;

const noPage = (): ApiError => new ApiError('not_found', 'Not found');

/**
 * The public page of a badge, and the logo and the picture on it. Nothing says why a key opens
 * nothing.
 */
export function registerPublicBadgeRoutes(api: Api, db: () => Database): void {
  const limits = linkLimits({ reads: READS, misses: MISSES });

  async function pageOf(raw: string, address: string): Promise<BadgePageRow> {
    const key = BadgePageKey.safeParse(raw);
    const page = key.success ? await findBadgePage(db(), key.data) : undefined;
    if (!page) {
      limits.missed(address);
      throw noPage();
    }
    limits.read(raw);
    return page;
  }

  api.route({
    ...read,
    path: '/public/badges/:key',
    response: PublicBadge,
    handler: async ({ params, clientAddress }) => {
      const { organisationId, givenAt, ...badge } = await pageOf(params.key, clientAddress);
      const { name: company, look, logo } = await brandOf(db(), organisationId);
      return { ...badge, company, look, logo, givenOn: givenAt.toISOString().slice(0, 10) };
    },
  });

  api.route({
    ...read,
    path: '/public/badges/:key/logo',
    response: BrandPicture,
    handler: async ({ params, clientAddress }) => {
      const { organisationId } = await pageOf(params.key, clientAddress);
      const picture = await findBrandPicture(db(), organisationId, 'logo');
      if (!picture) {
        throw noPage();
      }
      const { version, contentType, bytes } = picture;
      return { version, contentType, data: bytes.toString('base64') };
    },
  });

  api.route({
    ...read,
    path: '/public/badges/:key/picture',
    response: BrandPicture,
    handler: async ({ params, clientAddress }) => {
      const { organisationId, picture } = await pageOf(params.key, clientAddress);
      if (!picture) {
        throw noPage();
      }
      return answerPicture(await findBadgePicture(db(), organisationId, picture.version));
    },
  });
}
