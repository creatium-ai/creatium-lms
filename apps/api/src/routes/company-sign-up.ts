import {
  CompanyAddressSuggestion,
  CompanySignUpBody,
  CompanySignUpResponse,
  CompanySignUpStatus,
  ConfirmCompanySignUpBody,
  ConfirmCompanySignUpResponse,
} from '@open-lms/contracts';
import { nextCompanySlug, type Database } from '@open-lms/db';
import { confirm, sendCode, signUpSetup, type SignUp } from '../company-sign-up/service.js';
import { type Log } from '../http/request-context.js';
import { type Api } from '../http/route.js';
import { type InviteSetup } from '../invites/setup.js';

const path = '/company-sign-up';
const read = { method: 'get', access: 'public', cacheControl: 'no-store' } as const;
const post = { ...read, method: 'post', errors: ['conflict', 'too_many_requests'] } as const;

function registerWrites(api: Api, db: () => Database, setup: SignUp) {
  api.route({
    ...post,
    path,
    body: CompanySignUpBody,
    response: CompanySignUpResponse,
    handler: (request) => sendCode(db(), setup, request),
  });
  api.route({
    ...post,
    path: path + '/confirm',
    errors: [...post.errors, 'auth_unavailable'],
    body: ConfirmCompanySignUpBody,
    response: ConfirmCompanySignUpResponse,
    handler: ({ clientAddress, body }) => {
      setup.limits.confirm(clientAddress);
      return confirm(db(), setup, body);
    },
  });
}

export function registerCompanySignUpRoutes(
  api: Api,
  db: () => Database,
  invites: InviteSetup,
  log: Log,
) {
  const setup = signUpSetup(invites, log);
  if (!setup) {
    return;
  }
  // The web app checks this before showing /start. No account or company details are sent.
  api.route({
    ...read,
    path,
    response: CompanySignUpStatus,
    handler: () => ({ enabled: true as const, passwordRequired: true }),
  });
  api.route({
    ...read,
    path: path + '/address',
    query: CompanyAddressSuggestion,
    response: CompanyAddressSuggestion,
    errors: ['too_many_requests'],
    handler: async ({ query, clientAddress }) => {
      setup.limits.lookup(clientAddress);
      return { slug: await nextCompanySlug(db(), query.slug) };
    },
  });
  registerWrites(api, db, setup);
}
