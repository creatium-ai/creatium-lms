import {
  GoogleCompanyBody,
  GoogleCompanyResponse,
  GoogleSignInBody,
  GoogleSignInResponse,
  GoogleSignInStatus,
} from '@open-lms/contracts';
import { type Database } from '@open-lms/db';
import { signInWithGoogle } from '../google-sign-in/account.js';
import { accountOf, makeCompany, nextOnSignUp } from '../google-sign-in/company.js';
import { joinWithGoogle } from '../google-sign-in/invite.js';
import { type GooglePerson } from '../google-sign-in/provider.js';
import { depsOf, orDown, type GoogleSignIn } from '../google-sign-in/start.js';
import { readTicket, ticketFor } from '../google-sign-in/ticket.js';
import { type SignUp } from '../company-sign-up/service.js';
import { type Log } from '../http/request-context.js';
import { type Api } from '../http/route.js';

const PATH = '/google-sign-in';
const open = { access: 'public', cacheControl: 'no-store' } as const;
const post = { ...open, method: 'post' } as const;

async function onSignUp(
  { settings, signUp, ...google }: GoogleSignIn & { signUp: SignUp },
  person: GooglePerson,
  db: Database,
  log: Log,
): Promise<GoogleSignInResponse> {
  const next = await nextOnSignUp({ db, proven: google.proven, signUp, log }, person);
  if ('answer' in next) {
    return next.answer;
  }
  const email = next.make === 'account' ? person.email : next.make.email;
  const ticket = ticketFor(settings.clientSecret, { person, account: accountOf(next.make) });
  return { kind: 'company', email, ticket };
}

async function answerTo(
  google: GoogleSignIn,
  { signUp, invite, ...sent }: GoogleSignInBody,
  db: Database,
  log: Log,
): Promise<GoogleSignInResponse> {
  const person = await google.person(sent);
  google.limitAccount(person.id);
  const deps = depsOf(google, db);
  if (invite !== undefined) {
    return joinWithGoogle({ ...deps, join: google.join, log }, person, invite);
  }
  return signUp && google.signUp
    ? onSignUp({ ...google, signUp: google.signUp }, person, db, log)
    : signInWithGoogle(deps, person);
}

/** The last step of a sign-up. Registered only where people can sign up. */
function registerCompany(api: Api, db: () => Database, google: GoogleSignIn, signUp: SignUp): void {
  api.route({
    ...post,
    path: PATH + '/company',
    errors: ['conflict', 'too_many_requests', 'auth_unavailable'],
    body: GoogleCompanyBody,
    response: GoogleCompanyResponse,
    handler: ({ body: { ticket, ...company }, clientAddress, log }) => {
      signUp.limits.confirm(clientAddress);
      const held = readTicket(google.settings.clientSecret, ticket);
      if (held) {
        google.limitAccount(held.person.id);
      }
      return orDown(() => makeCompany({ ...depsOf(google, db()), signUp, log }, held, company));
    },
  });
}

/**
 * "Continue with Google". While it is off there is no such address. A verified Google address does
 * what a right emailed code does, and never puts anyone in a company they were not invited to.
 */
export function registerGoogleSignIn(
  api: Api,
  db: () => Database,
  google: GoogleSignIn | undefined,
): void {
  if (!google) {
    return;
  }
  const { clientId, authorizeUrl } = google.settings;
  api.route({
    ...open,
    method: 'get',
    path: PATH,
    response: GoogleSignInStatus,
    handler: () => ({ clientId, authorizeUrl }),
  });
  api.route({
    ...post,
    path: PATH,
    errors: ['not_found', 'too_many_requests', 'auth_unavailable'],
    body: GoogleSignInBody,
    response: GoogleSignInResponse,
    handler: async ({ body, clientAddress, log }) => {
      google.limitAddress(clientAddress);
      const answer = await orDown(() => answerTo(google, body, db(), log));
      log({ level: 'info', msg: `Google sign-in: ${answer.kind}` });
      return answer;
    },
  });
  if (google.signUp) {
    registerCompany(api, db, google, google.signUp);
  }
}
