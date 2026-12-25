import { WebsiteBrandAnswer, WebsiteBrandBody, WebsitePictures } from '@open-lms/contracts';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { attemptCap } from '../invites/attempts.js';
import { toolFetch, type Fetch } from '../lti/tool-fetch.js';
import { websiteOf } from '../website-brand/address.js';
import { readBrand } from '../website-brand/read-brand.js';
import { readPictures } from '../website-brand/read-pictures.js';
import { TooBusy, turns } from '../website-brand/turns.js';

/** For one company. Each reading may ask another website for a good many files. */
const READS = { most: 10, windowMs: 10 * 60_000 };

/** For the whole server: what a website sends is in memory while it is read. */
const AT_ONCE = 2;
const MOST_WAITING = 8;

const onTheInternet = toolFetch({ allowThisMachine: false, publicOnly: true });

type Limit = (organisationId: string) => void;

function limitOf(what: { most: number; windowMs: number }): Limit {
  const reads = attemptCap(what);
  return (organisationId) => {
    if (!reads.take(organisationId)) {
      throw new ApiError('too_many_requests', 'Too many tries. Wait a few minutes.', undefined, {
        retryAfterMs: reads.waitMs(organisationId),
      });
    }
  };
}

function requireWebsite(address: string): URL {
  const website = websiteOf(address);
  if (!website) {
    throw new ApiError('validation_failed', 'Some of the input is not valid', [
      { path: 'body.address', message: 'Type a web address such as yourcompany.com' },
    ]);
  }
  return website;
}

function askLater(error: unknown): never {
  if (error instanceof TooBusy) {
    throw new ApiError('too_many_requests', 'Too many websites are being read. Try again soon.');
  }
  throw error;
}

const SHARED = {
  method: 'post',
  access: 'org.manage',
  whileMoveFinishes: true,
  body: WebsiteBrandBody,
  errors: ['too_many_requests'],
} as const;

/** Both read a website and save nothing. `fetch`: for tests. */
export function registerWebsiteBrandRoutes(api: Api, fetch: Fetch = onTheInternet): void {
  const limitBrands = limitOf(READS);
  const limitPictures = limitOf(READS);
  const inTurn = turns(AT_ONCE, MOST_WAITING);

  /** Proposes colors, fonts and corners from the website of a company. */
  api.route({
    ...SHARED,
    path: '/admin/brand/website',
    response: WebsiteBrandAnswer,
    handler: async ({ principal, body, log }) => {
      const website = requireWebsite(body.address);
      const company = principal.organisationId;
      limitBrands(company);
      const brand = await inTurn(company, () => readBrand(fetch, website)).catch(askLater);
      log({ level: 'info', msg: 'website read for a brand', found: brand !== null });
      return { brand };
    },
  });

  /** Its logos and photos. On its own, because pictures take longer than colors. */
  api.route({
    ...SHARED,
    path: '/admin/brand/website/pictures',
    response: WebsitePictures,
    handler: async ({ principal, body, log }) => {
      const website = requireWebsite(body.address);
      const company = principal.organisationId;
      limitPictures(company);
      const found = await inTurn(company, () => readPictures(fetch, website)).catch(askLater);
      const { logos, photos } = found;
      const counts = { logos: logos.length, photos: photos.length };
      log({ level: 'info', msg: 'website read for pictures', ...counts });
      return found;
    },
  });
}
