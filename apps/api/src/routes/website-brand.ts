import { WebsiteBrandAnswer, WebsiteBrandBody } from '@open-lms/contracts';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { attemptCap } from '../invites/attempts.js';
import { toolFetch, type Fetch } from '../lti/tool-fetch.js';
import { websiteOf } from '../website-brand/address.js';
import { readBrand } from '../website-brand/read-brand.js';
import { TooBusy, turns } from '../website-brand/turns.js';

/** For one company. Each reading may ask another website for a good many files. */
const READS = { most: 10, windowMs: 10 * 60_000 };

/** For the whole server: what a website sends is in memory while it is read. */
const AT_ONCE = 2;
const MOST_WAITING = 8;

const onTheInternet = toolFetch({ allowThisMachine: false, publicOnly: true });

function askLater(error: unknown): never {
  if (error instanceof TooBusy) {
    throw new ApiError('too_many_requests', 'Too many websites are being read. Try again soon.');
  }
  throw error;
}

/** `fetch`: for tests. */
export function registerWebsiteBrandRoute(api: Api, fetch: Fetch = onTheInternet): void {
  const reads = attemptCap(READS);
  const inTurn = turns(AT_ONCE, MOST_WAITING);
  /** Reads a website and proposes a brand from it. Saves nothing. */
  api.route({
    method: 'post',
    path: '/admin/brand/website',
    access: 'org.manage',
    whileMoveFinishes: true,
    body: WebsiteBrandBody,
    response: WebsiteBrandAnswer,
    errors: ['too_many_requests'],
    handler: async ({ principal, body, log }) => {
      const website = websiteOf(body.address);
      if (!website) {
        throw new ApiError('validation_failed', 'Some of the input is not valid', [
          { path: 'body.address', message: 'Type a web address such as yourcompany.com' },
        ]);
      }
      if (!reads.take(principal.organisationId)) {
        throw new ApiError('too_many_requests', 'Too many tries. Wait a few minutes.', undefined, {
          retryAfterMs: reads.waitMs(principal.organisationId),
        });
      }
      const brand = await inTurn(principal.organisationId, () => readBrand(fetch, website)).catch(
        askLater,
      );
      log({ level: 'info', msg: 'website read for a brand', found: brand !== null });
      return { brand };
    },
  });
}
