import { z } from 'zod';
import { ADMIN_ROLES, type Role, UNNAMED_ORGANISATION } from '@open-lms/contracts';
import {
  bootstrapFirstAdmin,
  CompanyLimitError,
  type Database,
  type FirstAdminResult,
} from '@open-lms/db';
import { reasonOf } from './errors.js';
import { type Log } from './http/request-context.js';

type Env = Record<string, string | undefined>;

export const FIRST_ADMIN_ROLE: Role = 'it_admin';
const Email = z.email();
const SETTING = 'BOOTSTRAP_ADMIN_EMAIL';

const OUTCOME: Record<FirstAdminResult, { level: 'info' | 'error'; msg: string }> = {
  granted: {
    level: 'info',
    msg: `${SETTING}: that person is an admin and can sign in. Remove the setting once they have.`,
  },
  ignored: {
    level: 'info',
    msg: `${SETTING} ignored: an admin with a direct grant has already signed in. Remove the setting.`,
  },
  deactivated: {
    level: 'error',
    msg: `${SETTING} names a deactivated person, so nobody can sign in with it. Use another address.`,
  },
  ambiguous: {
    level: 'error',
    msg: `${SETTING} belongs to more than one person, so nobody can sign in with it. Use another address.`,
  },
  closed: {
    level: 'error',
    msg: `${SETTING} ignored because the organisation is closed. No account was changed.`,
  },
  sample: {
    level: 'error',
    msg: `${SETTING} names a person in the sample organisation, who cannot be the first admin. Use another address.`,
  },
};

/**
 * BOOTSTRAP_ADMIN_EMAIL names the person who sets the install up. They become an admin (the role
 * `it_admin`) and get in once the identity provider confirms that email. Only a signed-in, active
 * admin, of either admin role, with a direct grant stops recovery. Remove the setting after setup.
 */
export async function ensureFirstAdmin(db: Database, env: Env, log: Log): Promise<void> {
  const email = env[SETTING]?.trim();
  if (!email) {
    return;
  }
  // The address is kept out of every message: start-up errors end up in logs.
  if (!Email.safeParse(email).success) {
    throw new Error(`${SETTING} is not an email address`);
  }
  const result = await bootstrapFirstAdmin(db, {
    email,
    organisationName: UNNAMED_ORGANISATION,
    role: FIRST_ADMIN_ROLE,
    adminRoles: ADMIN_ROLES,
  }).catch((err: unknown) => {
    if (err instanceof CompanyLimitError) {
      log({ level: 'error', msg: `${SETTING} ignored because the people limit is ${err.limit}.` });
      return undefined;
    }
    throw new Error(`Could not set up the first admin: ${reasonOf(err)}`);
  });
  if (result) {
    log(OUTCOME[result]);
  }
}
