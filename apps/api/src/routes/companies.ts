import { type ErrorRequestHandler, type Express } from 'express';
import { z } from 'zod';
import {
  AppLanguage,
  BRAND_PICTURES,
  BrandPicture,
  CompanySignIn,
  CompanySlug,
} from '@open-lms/contracts';
import {
  findBrandPicture,
  findOrganisationBySlug,
  haveOwnSignIn,
  type Database,
} from '@open-lms/db';
import { googleSettings } from '../google-sign-in/settings.js';
import { addressNotFound, unreadablePath } from '../http/error-handler.js';
import { type Api } from '../http/route.js';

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

type TakesPeople = (organisationId: string) => Promise<boolean>;

/** Left out while the company has chosen none. */
function languageOf(language: string | null) {
  const known = AppLanguage.safeParse(language);
  return known.success ? { language: known.data } : {};
}

async function signInOf(
  db: () => Database,
  slug: string,
  takesPeople: TakesPeople,
): Promise<CompanySignIn> {
  const { id, name, language, look, logo, icon, signIn } = await lookup(db, slug);
  const [own, joining] = await Promise.all([saysOwnSignIn(db(), id), takesPeople(id)]);
  return {
    ...{ name, look, logo, icon, signIn },
    ...(own ? { ownSignIn: true as const } : {}),
    ...(joining ? { joining: true as const } : {}),
    ...languageOf(language),
  };
}

// No limit on tries: one shared by everyone would let a stranger close every company's sign-in.
// `db` is asked for only once the address is one that can be.
async function lookup(db: () => Database, raw: string) {
  const slug = CompanySlug.safeParse(raw);
  const row = slug.success ? await findOrganisationBySlug(db(), slug.data) : undefined;
  if (!row) {
    throw addressNotFound();
  }
  return row;
}

/** The name, colours and optional pictures visible on the company's sign-in page. Off unless COMPANY_ADDRESSES is true. */
export function registerCompanyRoutes(
  api: Api,
  db: () => Database,
  app: Express,
  /** Whether people may join this company by themselves. */
  takesPeople: TakesPeople = () => Promise.resolve(false),
): void {
  if (process.env.COMPANY_ADDRESSES !== 'true') {
    return;
  }
  api.route({
    ...read,
    path: '/companies/:slug',
    response: CompanySignIn,
    handler: ({ params }) => signInOf(db, params.slug, takesPeople),
  });
  for (const kind of PUBLIC_PICTURES) {
    api.route({
      ...read,
      path: `/companies/:slug/${BRAND_PICTURES[kind]}`,
      response: BrandPicture,
      handler: async ({ params }) => {
        const { id } = await lookup(db, params.slug);
        const picture = await findBrandPicture(db(), id, kind);
        if (!picture) {
          throw addressNotFound();
        }
        const { version, contentType, bytes } = picture;
        return { version, contentType, data: bytes.toString('base64') };
      },
    });
  }
  app.use('/companies', badAddress);
}
