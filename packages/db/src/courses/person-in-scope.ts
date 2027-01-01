import { and, eq } from 'drizzle-orm';
import { users } from '../schema.js';
import { type Database } from '../sign-in.js';
import { personInScope, type UnitScope } from '../unit-scope.js';

/** Whether the person is one the caller may read about. */
export async function covers(db: Database, scope: UnitScope, userId: string): Promise<boolean> {
  const [person] = await db
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        eq(users.id, userId),
        eq(users.organisationId, scope.organisationId),
        personInScope(scope, users.id),
      ),
    );
  return person !== undefined;
}
