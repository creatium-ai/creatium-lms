import { sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { rowsOf } from '../courses/raw.js';
import { type Database } from '../sign-in.js';

/** `paused`: an admin stopped it. `not_listed`: whoever runs the server no longer allows its hosts. */
export type AddonStop = 'paused' | 'not_listed';

// Each of its hosts has to be on the list, or below one that is.
const unlisted = (hosts: SQL, listed: readonly string[]) => sql`exists (
  select 1 from unnest(${hosts}) as n(host) where not exists (
    select 1 from unnest(${sql.param([...listed])}::text[]) as l(host)
    where n.host = l.host or right(n.host, char_length(l.host) + 1) = '.' || l.host))`;

/** The host of an address, as the list has it. An address nobody can read has one that is on no list. */
const hostOf = (address: string): string =>
  URL.canParse(address) ? new URL(address).hostname : '';

/**
 * Why the add-on of this row does nothing now. Null while it works. `opensAt`: where it is about to
 * open, which has to be on the list like the addresses in its file.
 */
export const stopOf = (
  addon: SQL,
  listed: readonly string[],
  opensAt?: string,
): SQL<AddonStop | null> => {
  const own = sql`${addon}.hosts`;
  const hosts =
    opensAt === undefined ? own : sql`${own} || ${sql.param([hostOf(opensAt)])}::text[]`;
  return sql`case when ${unlisted(hosts, listed)} then 'not_listed'
    when ${addon}.paused_at is not null then 'paused' end`;
};

/** Whether this tool is an add-on that is stopped. A tool that was added by hand never is. */
export const isStoppedTool = (toolId: SQL, listed: readonly string[]): SQL => sql`exists (
  select 1 from lti_addons a where a.tool_id = ${toolId}
    and ${stopOf(sql`a`, listed)} is not null)`;

/** Asked each time such a tool is opened, asks for something or is told something. */
export async function addonStop(
  db: Database | Transaction,
  toolId: string,
  listed: readonly string[],
  opensAt?: string,
): Promise<AddonStop | undefined> {
  const [found] = await rowsOf<{ why: AddonStop | null }>(
    db,
    sql`select ${stopOf(sql`a`, listed, opensAt)} as "why" from lti_addons a where a.tool_id = ${toolId}`,
  );
  return found?.why ?? undefined;
}
