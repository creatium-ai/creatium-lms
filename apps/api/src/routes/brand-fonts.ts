import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  findBrandFont,
  FONT_LIMIT,
  FONT_TYPES,
  removeBrandFont,
  saveBrandFont,
  type Database,
} from '@open-lms/db';
import { fontType } from '../brand-fonts/validate.js';
import { ApiError } from '../errors.js';
import { readBytes } from '../http/read-bytes.js';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';

const ADMIN = '/admin/brand/fonts/:slot';
const Slot = z.strictObject({ slot: z.string().regex(/^[1-8]$/) });
const Version = z.strictObject({ version: z.uuid() });
const File = z.object({
  bytes: z.instanceof(Buffer),
  contentType: z.enum(FONT_TYPES),
  version: z.uuid(),
});

const missing = () => new ApiError('not_found', 'This font is not available.');
const tooLarge = () => new ApiError('payload_too_large', 'Choose a font of 2 MB or less.');

function sendFont(file: z.infer<typeof File>, req: Request, res: Response): Promise<void> {
  const site = req.get('sec-fetch-site');
  if (site && site !== 'same-origin') {
    throw new ApiError('forbidden', 'This font is only available on this site.');
  }
  res.removeHeader('Access-Control-Allow-Origin');
  res.set({
    'Content-Type': file.contentType,
    'Content-Length': String(file.bytes.length),
    'Cross-Origin-Resource-Policy': 'same-origin',
    'X-Content-Type-Options': 'nosniff',
    'X-Brand-Font-Version': file.version,
  });
  res.end(file.bytes);
  return Promise.resolve();
}

function registerWrite(api: Api, db: () => Database) {
  api.route({
    method: 'put',
    path: ADMIN,
    access: 'org.manage',
    params: Slot,
    query: z.strictObject({ licensed: z.literal('true') }),
    rawBody: 'application/octet-stream',
    response: Version,
    errors: ['payload_too_large', 'company_storage_limit'],
    handler: async ({ principal, params, requestId, raw }) => {
      const bytes = await readBytes(raw, FONT_LIMIT, tooLarge);
      const contentType = fontType(bytes);
      return saveBrandFont(db(), actorOf(principal, requestId), {
        slot: Number(params.slot),
        bytes,
        contentType,
      });
    },
  });
  api.route({
    method: 'delete',
    path: ADMIN,
    access: 'org.manage',
    params: Slot,
    query: Version,
    response: Version,
    errors: ['not_found'],
    handler: async ({ principal, requestId, params, query }) => {
      const actor = actorOf(principal, requestId);
      const removed = await removeBrandFont(db(), actor, Number(params.slot), query.version);
      if (!removed) {
        throw missing();
      }
      return removed;
    },
  });
}

/** Isolated until the company font migration and quota accounting are available. */
export function registerBrandFontRoutes(api: Api, db: () => Database) {
  registerWrite(api, db);
  api.route({
    method: 'get',
    path: '/me/brand/fonts/:slot',
    access: 'signed-in',
    params: Slot,
    cacheControl: 'private, no-store',
    response: File,
    errors: ['not_found', 'forbidden'],
    statuses: [200],
    sends: FONT_TYPES,
    send: sendFont,
    handler: async ({ principal, params }) => {
      const file = await findBrandFont(db(), principal.organisationId, Number(params.slot));
      if (!file) {
        throw missing();
      }
      return file;
    },
  });
}
