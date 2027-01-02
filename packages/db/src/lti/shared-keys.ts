import { and, eq, isNull, sql } from 'drizzle-orm';
import { ltiSharedCourses as s } from '../schema.js';
import { type Database } from '../sign-in.js';

/** The public half of our key for one shared course, for the other LMS to check us with. */
export async function sharedCourseKey(
  db: Database,
  id: string,
): Promise<Record<string, string> | undefined> {
  const [found] = await db
    .select({ key: s.publicJwk })
    .from(s)
    .where(and(eq(s.id, id), isNull(s.removedAt)));
  return found?.key;
}

export type SealedSharedKey = Pick<typeof s.$inferSelect, 'kid' | 'sealedPrivateKey'>;

/** Those whose sealed key does not start as one under the key the install has now. */
export const sharedKeysToReseal = (db: Database, prefix: string): Promise<SealedSharedKey[]> =>
  db
    .select({ kid: s.kid, sealedPrivateKey: s.sealedPrivateKey })
    .from(s)
    .where(and(isNull(s.removedAt), sql`not starts_with(${s.sealedPrivateKey}, ${prefix})`));

/** The same key under another seal. Nothing an admin set changes, so the time of that stays. */
export async function resealSharedKey(
  db: Database,
  before: SealedSharedKey,
  sealedPrivateKey: string,
): Promise<void> {
  await db
    .update(s)
    .set({ sealedPrivateKey, updatedAt: sql`${s.updatedAt}` })
    .where(and(eq(s.kid, before.kid), eq(s.sealedPrivateKey, before.sealedPrivateKey)));
}
