import { type ErrorRequestHandler, type Express } from 'express';
import { z } from 'zod';
import { BRAND_PICTURES, BrandPicture, CompanySignIn, CompanySlug } from '@open-lms/contracts';
import {
  findBrandPicture,
  findOrganisationBySlug,
  haveOwnSignIn,
  type Database,
} from '@open-lms/db';
import { googleSettings } from '../google-sign-in/settings.js';
import { addressNotFound, unreadablePath } from '../http/error-handler.js';
import { type Api } from '../http/route.js';
import { type Log } from '../http/request-context.js';
import { type InviteSetup } from '../invites/setup.js';
import { registerDomainJoin } from './domain-join.js';

const read = {
  method: 'get',
  access: 'public',
  cacheControl: 'no-store',
  // Validate inside the handler so malformed and unknown addresses get the same 404.
  params: z.object({ slug: z.string() }),
  errors: ['not_found'],
} as const;

/** These are on the sign-in page, so a visitor sees them. No other picture is. */
const PUBLIC_PICTURES = ['logo', 'icon', 'signIn'] as const;

// Express rejects invalid percent encoding before the route handler can see the slug.
const badAddress: ErrorRequestHandler = (err, _req, _res, next) =>
  next(unreadablePath(err) ? addressNotFound() : err);

/** Only the button for Google asks for this, so nobody else is told. */
const saysOwnSignIn = async (db: Database, id: string): Promise<boolean> =>
  googleSettings(process.env).on && haveOwnSignIn(db, [id]);

/** The name, colours and optional pictures visible on the company's sign-in page. Off unless COMPANY_ADDRESSES is true. */
export function registerCompanyRoutes(
  api: Api,
  db: () => Database,
  app: Express,
  invites: InviteSetup,
  log: Log,
): void {
  const joining = registerDomainJoin(api, db, invites, log);
  if (process.env.COMPANY_ADDRESSES !== 'true') {
    return;
  }
  const lookup = lookupCompany(db);
  api.route({
    ...read,
    path: '/companies/:slug',
    response: CompanySignIn,
    handler: async ({ params }) => {
      const { id, name, look, logo, icon, signIn } = await lookup(params.slug);
      const own = await saysOwnSignIn(db(), id);
      const join = await joining(id);
      return {
        name,
        look,
        logo,
        icon,
        signIn,
        ...(own ? { ownSignIn: true as const } : {}),
        ...join,
      };
    },
  });
  registerPictures(api, db, lookup);
  app.use('/companies', badAddress);
}

function lookupCompany(db: () => Database) {
  // No limit on tries: one shared by everyone would let a stranger close every company's sign-in.
  return async (raw: string) => {
    const slug = CompanySlug.safeParse(raw);
    const row = slug.success ? await findOrganisationBySlug(db(), slug.data) : undefined;
    if (!row) {
      throw addressNotFound();
    }
    return row;
  };
}

function registerPictures(api: Api, db: () => Database, lookup: ReturnType<typeof lookupCompany>) {
  for (const kind of PUBLIC_PICTURES) {
    api.route({
      ...read,
      path: `/companies/:slug/${BRAND_PICTURES[kind]}`,
      response: BrandPicture,
      handler: async ({ params }) => {
        const { id } = await lookup(params.slug);
        const picture = await findBrandPicture(db(), id, kind);
        if (!picture) {
          throw addressNotFound();
        }
        const { version, contentType, bytes } = picture;
        return { version, contentType, data: bytes.toString('base64') };
      },
    });
  }
}
