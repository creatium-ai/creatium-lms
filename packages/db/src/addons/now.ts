import { createHash } from 'node:crypto';
import { and, asc, eq } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { type LtiToolRow, TOOL_FIELDS } from '../lti/write-tool.js';
import { ltiAddons, ltiTools, webhooks } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type WebhookRow } from '../webhooks/settings.js';
import { type AddonRow } from './read.js';

/** An add-on with all that a new file of it can change. */
export interface AddonNow {
  addon: AddonRow;
  tool: LtiToolRow;
  /** Those that use its ids for people. */
  webhooks: WebhookRow[];
  /** Stands for all of this: it is another one as soon as any of it changes. */
  seen: string;
}

/** Without its pause, which an update leaves as it is. */
function seenOf({ addon, tool, webhooks: its }: Omit<AddonNow, 'seen'>): string {
  const { hosts, maker, description, icon, asked } = addon;
  const all = [
    [tool.id, hosts, maker, description, icon, asked],
    TOOL_FIELDS.map((field) => tool[field]),
    its.map(({ id, url, events }) => [id, url, events]),
  ];
  return createHash('sha256').update(JSON.stringify(all)).digest('base64url');
}

/** The add-on of this domain as it is now. */
export async function addonNow(
  db: Database | Transaction,
  organisationId: string,
  domain: string,
): Promise<AddonNow | undefined> {
  const [found] = await db
    .select({ addon: ltiAddons, tool: ltiTools })
    .from(ltiAddons)
    .innerJoin(ltiTools, eq(ltiTools.id, ltiAddons.toolId))
    .where(and(eq(ltiAddons.organisationId, organisationId), eq(ltiAddons.domain, domain)));
  if (!found) {
    return undefined;
  }
  const its = await db
    .select()
    .from(webhooks)
    .where(
      and(eq(webhooks.organisationId, organisationId), eq(webhooks.toolId, found.addon.toolId)),
    )
    .orderBy(asc(webhooks.createdAt), asc(webhooks.id));
  const now = { ...found, webhooks: its };
  return { ...now, seen: seenOf(now) };
}
