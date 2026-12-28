import { and, eq, inArray, sql } from 'drizzle-orm';
import { connectorSignIns } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type SignInOwner } from './sign-ins.js';

const markerOf = ({ organisationId, userId }: SignInOwner) => {
  const table = connectorSignIns;
  return and(
    eq(table.organisationId, organisationId),
    eq(table.userId, userId),
    eq(table.sealedKey, ''),
  );
};

/** Removes only this attempt, leaving any later browser sign-in in place. */
export async function finishSignIn(
  db: Database,
  person: SignInOwner,
  finishId: string,
  mustBeCurrent = false,
): Promise<boolean> {
  const table = connectorSignIns;
  const [removed] = await db
    .delete(table)
    .where(
      and(
        markerOf(person),
        eq(table.stateHash, finishId),
        mustBeCurrent ? sql`${table.expiresAt} > clock_timestamp()` : undefined,
      ),
    )
    .returning({ finishId: table.stateHash });
  return Boolean(removed);
}

/** Invalidates in-flight token exchanges before a shared grant can be revoked. */
export async function invalidateFinishes(db: Database, person: SignInOwner, providers: string[]) {
  await db
    .delete(connectorSignIns)
    .where(and(markerOf(person), inArray(connectorSignIns.provider, providers)));
}
