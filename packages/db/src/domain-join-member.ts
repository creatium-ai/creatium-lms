import { randomUUID } from 'node:crypto';
import { and, eq, gt, sql } from 'drizzle-orm';
import { nobodyIn } from './audit-actor.js';
import { type Transaction } from './audit.js';
import { CompanyLimitError } from './company-limits.js';
import { companyEmailKnown } from './company-sign-up.js';
import { aloneWithAddress } from './invites/alone.js';
import { isLive } from './invites/end.js';
import { accountIsSomebody } from './my-lms.js';
import { rememberVouched } from './vouched-accounts.js';
import { peopleCapacity } from './people/capacity.js';
import { insertPerson } from './people/edit.js';
import { personInvites, users } from './schema.js';

interface Person {
  organisationId: string;
  email: string;
  displayName: string;
}

interface Newcomer extends Person {
  /** Makes the sign-in account. False when the one with this address is somebody's already. */
  provision: (
    person: Pick<Person, 'organisationId' | 'email'> & {
      personId: string;
      mayReuseAccount: (subject: string) => Promise<boolean>;
    },
  ) => Promise<boolean>;
  /** Whether the company still lets this address in. */
  mayJoin: () => Promise<boolean>;
}

type Outcome = 'created' | 'existing' | 'invite' | 'unavailable';

// A current invite already holds the role and place. Only the normal invite flow may use it.
// Nothing here links the account to an existing person, replaces a role or restores access.
async function knownHere(tx: Transaction, { organisationId, email }: Person): Promise<Outcome> {
  const [person] = await tx
    .select({ status: users.status, removed: users.scimDeletedAt, invite: personInvites.id })
    .from(users)
    .leftJoin(
      personInvites,
      and(
        eq(personInvites.userId, users.id),
        eq(personInvites.organisationId, organisationId),
        isLive,
        gt(personInvites.expiresAt, sql`clock_timestamp()`),
      ),
    )
    .where(and(eq(users.organisationId, organisationId), eq(users.email, sql`lower(${email})`)));
  if (!person || person.removed || person.status === 'deactivated') {
    return 'unavailable';
  }
  return person.status === 'invited' && person.invite ? 'invite' : 'existing';
}

class Refused extends Error {}

/**
 * The account comes first. It can take the sign-in server seconds, and a new person holds locks
 * that others in the company wait for. If the person is refused after it, the account belongs to
 * nobody, and whoever proves the address again takes it up.
 */
async function addLearner(tx: Transaction, newcomer: Newcomer): Promise<Outcome> {
  const { organisationId, email, displayName } = newcomer;
  if (await companyEmailKnown(tx, email)) {
    return knownHere(tx, newcomer);
  }
  if ((await peopleCapacity(tx, organisationId))?.remaining === 0) {
    return 'unavailable';
  }
  const id = randomUUID();
  // A sign-in account may have changed its email since it was linked or deactivated.
  const mayReuseAccount = async (subject: string) =>
    !(await accountIsSomebody(tx, subject)) && !(await rememberVouched(tx, subject, [])).length;
  if (!(await newcomer.provision({ organisationId, email, personId: id, mayReuseAccount }))) {
    return 'unavailable';
  }
  const given = { id, email, displayName };
  const row = await insertPerson(tx, nobodyIn(organisationId), given, 'person.joined_by_domain');
  if (!row) {
    return knownHere(tx, newcomer);
  }
  // The company is held from here on. An admin or an import can have been faster than the sign-in
  // server, and two people waiting with one address would keep both out.
  if (!(await newcomer.mayJoin()) || (await companyEmailKnown(tx, email, id))) {
    throw new Refused();
  }
  return 'created';
}

/**
 * Called only after a right code, with the address held. A refusal undoes the person, enrollments
 * and audit in the savepoint, leaving the outer transaction free to retire the code.
 */
export async function joinDomainMember(tx: Transaction, newcomer: Newcomer): Promise<Outcome> {
  try {
    const done = await aloneWithAddress(tx, newcomer.email, (step) => addLearner(step, newcomer));
    return done?.result ?? 'unavailable';
  } catch (error) {
    if (error instanceof CompanyLimitError || error instanceof Refused) {
      return 'unavailable';
    }
    throw error;
  }
}
