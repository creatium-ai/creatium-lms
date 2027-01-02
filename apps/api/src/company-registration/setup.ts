import { haveOwnSignIn, readRegistration, type Database } from '@open-lms/db';
import { signUpLimits, type SignUpLimits } from '../company-sign-up/limits.js';
import { type Log } from '../http/request-context.js';
import { companyAddressesOn } from '../invites/company-look.js';
import { type InviteSetup, type ReadySetup } from '../invites/setup.js';

export interface Registering {
  setup: InviteSetup;
  /** The same numbers as for a company that signs itself up, counted apart. */
  limits: SignUpLimits;
}

/** Undefined where companies have no address of their own: then nobody could ask for one. */
export function registering(setup: InviteSetup, log: Log): Registering | undefined {
  if (!companyAddressesOn()) {
    return undefined;
  }
  try {
    return { setup, limits: signUpLimits(process.env) };
  } catch (error) {
    // Where companies sign up by themselves, that says it already: the settings are the same.
    if (process.env.COMPANY_SIGN_UP !== 'true') {
      log({ level: 'warn', msg: `Joining a company is off. ${(error as Error).message}` });
    }
    return undefined;
  }
}

/** Joining takes an emailed code, and the page of an invite to choose a way to sign in. */
export const canTakePeople = (setup: InviteSetup): setup is ReadySetup =>
  setup.mailer.configured && setup.webOrigin !== undefined && setup.accounts.join !== undefined;

/** Whether the company's sign-in page offers it. Everybody can see that page. */
export async function takesPeople(
  db: Database,
  { setup }: Registering,
  organisationId: string,
): Promise<boolean> {
  return (
    canTakePeople(setup) &&
    (await readRegistration(db, organisationId)).enabled &&
    !(await haveOwnSignIn(db, [organisationId]))
  );
}
