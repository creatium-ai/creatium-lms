import { and, eq, isNull } from 'drizzle-orm';
import { users } from '../schema.js';
import { mayTakeName } from '../first-sign-in.js';
import { type Database } from '../sign-in.js';

/**
 * The name an invited person gave on the page behind their link. Kept only while they are still
 * waiting to sign in and have none, by the same rule a first sign-in goes by.
 */
export async function nameInvitedPerson(
  db: Database,
  person: { personId: string; organisationId: string },
  displayName: string,
): Promise<void> {
  await db
    .update(users)
    .set({ displayName })
    .where(
      and(
        eq(users.id, person.personId),
        eq(users.organisationId, person.organisationId),
        eq(users.status, 'invited'),
        isNull(users.externalId),
        mayTakeName,
      ),
    );
}
