import { WebsiteBrandAnswer, WebsiteBrandBody, WebsitePictures } from '@open-lms/contracts';
import { type Principal } from '../auth/principal.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { attemptCap } from '../invites/attempts.js';
import { askedBy, toolFetch, type Fetch } from '../lti/tool-fetch.js';
import { websiteOf } from '../website-brand/address.js';
import { readBrand } from '../website-brand/read-brand.js';
import { jobsUntil } from '../website-brand/in-child.js';
import { type RunJob } from '../website-brand/jobs.js';
import { readPictures, UnreadableWebsite } from '../website-brand/read-pictures.js';
import { TookTooLong, TooBusy, turns } from '../website-brand/turns.js';
import { deadline } from '../website-brand/website-files.js';

/** For one company. Each reading may ask another website for a good many files. */
const READS = { most: 10, windowMs: 10 * 60_000 };

/** For the whole server: what a website sends is in memory while it is read. */
const AT_ONCE = 2;
const MOST_WAITING = 8;

const onTheInternet = toolFetch({ allowThisMachine: false, publicOnly: true });

/** Counts a try. Called when its turn has come, so one that was turned away is not counted. */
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
  if (error instanceof UnreadableWebsite) {
    throw new ApiError('not_found', 'We could not read this website.');
  }
  if (error instanceof TooBusy) {
    throw new ApiError('too_many_requests', 'Too many websites are being read. Try again soon.');
  }
  if (error instanceof TookTooLong) {
    throw new ApiError('too_many_requests', 'Reading this website took too long. Try again.');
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

interface Asked {
  principal: Principal;
  body: WebsiteBrandBody;
  gone: AbortSignal;
}
type Read<T> = (fetch: Fetch, website: URL, run: RunJob, signal: AbortSignal) => Promise<T>;

/** Both read a website and save nothing. `fetch`: for tests. */
export function registerWebsiteBrandRoutes(api: Api, fetch: Fetch = onTheInternet): void {
  const limitBrands = limitOf(READS);
  const limitPictures = limitOf(READS);
  const inTurn = turns(AT_ONCE, MOST_WAITING);
  const reading = <T>({ principal, body, gone }: Asked, limit: Limit, read: Read<T>) => {
    const website = requireWebsite(body.address);
    const work = () => {
      limit(principal.organisationId);
      return read(
        askedBy(principal.organisationId, fetch),
        website,
        jobsUntil(gone),
        deadline(gone),
      );
    };
    return inTurn(principal.organisationId, work, gone).catch(askLater);
  };

  /** Proposes colors, fonts and corners from the website of a company. */
  api.route({
    ...SHARED,
    path: '/admin/brand/website',
    response: WebsiteBrandAnswer,
    handler: async (asked) => {
      const brand = await reading(asked, limitBrands, readBrand);
      asked.log({ level: 'info', msg: 'website read for a brand', found: brand !== null });
      return { brand };
    },
  });

  /** Its logos and photos. On its own, because pictures take longer than colors. */
  api.route({
    ...SHARED,
    path: '/admin/brand/website/pictures',
    response: WebsitePictures,
    errors: [...SHARED.errors, 'not_found'],
    handler: async (asked) => {
      const found = await reading(asked, limitPictures, readPictures);
      const counts = { logos: found.logos.length, photos: found.photos.length };
      asked.log({ level: 'info', msg: 'website read for pictures', ...counts });
      return found;
    },
  });
}
