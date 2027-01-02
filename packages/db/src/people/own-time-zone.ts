import { and, eq, ne, sql } from 'drizzle-orm';
import { users } from '../schema.js';
import { type Database } from '../sign-in.js';

// Browsers still say some old names, such as Chrome in India, that a Postgres may no longer know.
const RENAMED: Readonly<Record<string, string>> = {
  'Africa/Asmera': 'Africa/Asmara',
  'America/Buenos_Aires': 'America/Argentina/Buenos_Aires',
  'America/Catamarca': 'America/Argentina/Catamarca',
  'America/Coral_Harbour': 'America/Atikokan',
  'America/Cordoba': 'America/Argentina/Cordoba',
  'America/Godthab': 'America/Nuuk',
  'America/Indianapolis': 'America/Indiana/Indianapolis',
  'America/Jujuy': 'America/Argentina/Jujuy',
  'America/Louisville': 'America/Kentucky/Louisville',
  'America/Mendoza': 'America/Argentina/Mendoza',
  'Asia/Calcutta': 'Asia/Kolkata',
  'Asia/Katmandu': 'Asia/Kathmandu',
  'Asia/Rangoon': 'Asia/Yangon',
  'Asia/Saigon': 'Asia/Ho_Chi_Minh',
  'Atlantic/Faeroe': 'Atlantic/Faroe',
  'Europe/Kiev': 'Europe/Kyiv',
  'Pacific/Enderbury': 'Pacific/Kanton',
  'Pacific/Ponape': 'Pacific/Pohnpei',
  'Pacific/Truk': 'Pacific/Chuuk',
};

interface Me {
  id: string;
  organisationId: string;
}

/**
 * Keeps the zone the person's browser is in, for the day on their certificates. It is said on each
 * visit, and written only when it changed. False for a zone this Postgres does not know: then the
 * one from before stays. Turning the account off clears it, and a page still open adds none. Not a change of the person for a directory, so `updated_at` stays too.
 */
export async function keepOwnTimeZone(db: Database, me: Me, said: string): Promise<boolean> {
  const mine = and(eq(users.id, me.id), eq(users.organisationId, me.organisationId));
  const today = RENAMED[said] ?? said;
  const [row] = await db.select({ kept: users.timeZone }).from(users).where(mine);
  if (row?.kept === today || row?.kept === said) {
    return true;
  }
  // The list of names is slow to read, so only for a new one.
  const known = db.$with('known').as(
    db
      .select({ name: sql<string>`name`.as('name') })
      .from(sql`pg_timezone_names`)
      .where(sql`name in (${today}, ${said})`)
      .orderBy(sql`name = ${today} desc`)
      .limit(1),
  );
  const saved = await db
    .with(known)
    .update(users)
    .set({ timeZone: sql`(select name from known)`, updatedAt: sql`${users.updatedAt}` })
    .where(and(mine, ne(users.status, 'deactivated'), sql`exists (select 1 from known)`))
    .returning({ id: users.id });
  return saved.length > 0;
}
