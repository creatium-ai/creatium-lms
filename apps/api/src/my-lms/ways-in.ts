import { type Database } from '@open-lms/db';
import { type SignUp } from '../company-sign-up/service.js';
import { googleSignIn } from '../google-sign-in/start.js';
import { type Log } from '../http/request-context.js';
import { type Api } from '../http/route.js';
import { type InviteSetup } from '../invites/setup.js';
import { registerGoogleSignIn } from '../routes/google-sign-in.js';
import { registerInviteRoutes } from '../routes/invites.js';
import { invitesOf } from './shared-accounts.js';

interface Around {
  /** How a company signs itself up, where it may. */
  signUp?: SignUp;
  log: Log;
}

/** Inviting people, and Google as a way in for them and for everybody else. */
export function registerWaysIn(
  api: Api,
  db: () => Database,
  options: Parameters<typeof invitesOf>[1],
  { signUp, log }: Around,
): InviteSetup {
  const invites = invitesOf(db, options);
  const join = registerInviteRoutes(api, db, invites);
  registerGoogleSignIn(api, db, googleSignIn(process.env, { ...invites, signUp, join }, log));
  return invites;
}
