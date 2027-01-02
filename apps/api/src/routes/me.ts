import { MeResponse } from '@open-lms/contracts';
import { getCommunitySettings, hasCatalog, type Database } from '@open-lms/db';
import { reasonOf } from '../errors.js';
import type { Log } from '../http/request-context.js';
import { type Api } from '../http/route.js';
import { type Principal } from '../auth/principal.js';
import { shortCache, type ShortCache } from '../overview/cache.js';

// The web asks on every page. One line per person is enough for as long as a sign-in can last.
const QUIET_MS = 10 * 60 * 60 * 1000;
const MAX_PEOPLE = 1000;

async function catalogMenu(db: (() => Database) | undefined, principal: Principal, log: Log) {
  try {
    return db && (await hasCatalog(db(), principal)) ? { hasCatalog: true as const } : {};
  } catch (err) {
    log({ level: 'warn', msg: 'Could not check catalog availability', error: reasonOf(err) });
    return { catalogCheckFailed: true as const };
  }
}

/**
 * Left out when it can't be told: a menu without one entry is better than no page. Somebody from
 * another LMS is here for one course only, so Community is not for them.
 */
async function communityMenu(db: (() => Database) | undefined, principal: Principal, log: Log) {
  if (principal.onlyCourse !== undefined) {
    return {};
  }
  try {
    const on = db && (await getCommunitySettings(db(), principal.organisationId)).enabled;
    return on ? { hasCommunity: true as const } : {};
  } catch (err) {
    log({ level: 'warn', msg: 'Could not check Community', error: reasonOf(err) });
    return {};
  }
}

export function registerMeRoutes(
  api: Api,
  db?: () => Database,
  showsMyLms: (principal: Principal) => boolean = () => false,
  told: ShortCache<void> = shortCache({ keepMs: QUIET_MS, maxEntries: MAX_PEOPLE }),
): void {
  /** Who is signed in and what they may do; the web app reads it to decide what to show. */
  api.route({
    method: 'get',
    path: '/me',
    access: 'signed-in',
    response: MeResponse,
    errors: ['invite_not_accepted'],
    mcp: {
      name: 'get_current_user',
      description:
        "Get the signed-in user's name, email, organization, roles and permissions. " +
        'Use this to check account identity or access. With rolesNeedSignIn, some roles are left ' +
        'out until the user signs in again in a browser and opens this LMS.',
    },
    handler: async ({ principal, log }) => {
      const signIn = principal.adminNeedsCode;
      if (signIn) {
        await told.get(principal.id, () =>
          Promise.resolve(
            log({ level: 'info', msg: 'admin roles held back, two-step missing', signIn }),
          ),
        );
      }
      return {
        ...principal,
        ...(showsMyLms(principal) ? { manyLms: true as const } : {}),
        ...(await catalogMenu(db, principal, log)),
        ...(await communityMenu(db, principal, log)),
      };
    },
  });
}
