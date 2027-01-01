import { isDeepStrictEqual } from 'node:util';
import { and, asc, eq } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { hostOf, type WebhookEventName } from '../audit-webhooks.js';
import { holdOpenCompany } from '../company-access.js';
import { type SealedKey } from '../connectors/connections.js';
import { holdLiveLtiTool } from '../lti/tools.js';
import { openScene } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { webhooks } from '../schema.js';
import { type Database } from '../sign-in.js';
import { usesDirectorySync } from './directory.js';

export type WebhookRow = typeof webhooks.$inferSelect;
export type WebhookRefusal =
  | 'not_allowed'
  | 'not_found'
  | 'no_tool'
  | 'no_directory'
  | 'too_many'
  | 'already_there'
  | 'changed_meanwhile'
  /** It is of an add-on that is stopped. */
  | 'stopped';

export interface NewWebhook {
  id: string;
  url: string;
  events: WebhookEventName[];
  /** Whose ids for people it uses. */
  toolId?: string;
  /** The system that manages the people, which has the ids of the directory sync. */
  directoryIds?: boolean;
  secret: SealedKey;
  /** How many a company may have. */
  limit: number;
}

const one = (organisationId: string, id: string) =>
  and(eq(webhooks.organisationId, organisationId), eq(webhooks.id, id));

/** One change at a time, by somebody who still may, in a company that is open. */
export const changingWebhooks = <T>(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  change: (tx: Transaction) => Promise<T>,
): Promise<T | 'not_allowed'> =>
  db.transaction(async (tx) => {
    await holdOpenCompany(tx, actor.organisationId, 'no key update');
    return (await openScene(tx, actor, policy)) ? change(tx) : 'not_allowed';
  });

/** Oldest first, so a new one does not move the others. */
export const listWebhooks = (db: Database, organisationId: string): Promise<WebhookRow[]> =>
  db
    .select()
    .from(webhooks)
    .where(eq(webhooks.organisationId, organisationId))
    .orderBy(asc(webhooks.createdAt), asc(webhooks.id));

export async function findWebhook(
  db: Database,
  organisationId: string,
  id: string,
): Promise<WebhookRow | undefined> {
  const [row] = await db.select().from(webhooks).where(one(organisationId, id));
  return row;
}

type Ids = Pick<NewWebhook, 'toolId' | 'directoryIds'>;

/** Why it cannot have the ids it asks for. */
async function idsRefused(tx: Transaction, organisationId: string, { toolId, directoryIds }: Ids) {
  if (toolId && !(await holdLiveLtiTool(tx, organisationId, toolId))) {
    return 'no_tool' as const;
  }
  return directoryIds && !(await usesDirectorySync(tx, organisationId))
    ? ('no_directory' as const)
    : undefined;
}

/** For the log: whose ids it has, when they are not its own. */
const idsOf = ({ toolId, directoryIds }: Ids) => {
  if (directoryIds) {
    return { webhookIds: 'directory' as const };
  }
  return toolId ? { webhookIds: 'tool' as const } : {};
};

export const addWebhook = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  webhook: NewWebhook,
): Promise<WebhookRow | WebhookRefusal> =>
  changingWebhooks(db, actor, policy, async (tx) => {
    const { organisationId } = actor;
    const refused =
      (await noRoomFor(tx, organisationId, webhook)) ??
      (await idsRefused(tx, organisationId, webhook));
    return refused ?? insertWebhook(tx, actor, webhook);
  });

/** Why the list takes no such address. */
export async function noRoomFor(
  tx: Transaction,
  organisationId: string,
  { url, limit }: Pick<NewWebhook, 'url' | 'limit'>,
): Promise<'already_there' | 'too_many' | undefined> {
  const there = await listWebhooks(tx, organisationId);
  // Also after an answer that was lost: its secret is not shown a second time.
  if (there.some((row) => row.url === url)) {
    return 'already_there';
  }
  return there.length >= limit ? 'too_many' : undefined;
}

/** For a caller that has looked whether it may be added. */
export async function insertWebhook(
  tx: Transaction,
  actor: PeopleActor,
  { id, url, events, secret, toolId, directoryIds }: NewWebhook,
): Promise<WebhookRow> {
  const { organisationId } = actor;
  const ids = { toolId, directoryIds };
  const { sealedKey: sealedSecret, sealedWith } = secret;
  const [row] = await tx
    .insert(webhooks)
    .values({ id, organisationId, url, events, ...ids, sealedSecret, sealedWith })
    .returning();
  await recordAudit(tx, actor, {
    action: 'webhook.added',
    targetId: organisationId,
    details: { webhookHost: hostOf(url), webhookEvents: events, ...idsOf(ids) },
  });
  return row;
}

interface EventsEdit {
  id: string;
  events: WebhookEventName[];
  /** What the sender saw. */
  was: WebhookEventName[];
}

/** What waits already is still sent: it happened while it was asked for. */
export const changeWebhookEvents = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  { id, events, was }: EventsEdit,
): Promise<WebhookRow | WebhookRefusal> =>
  changingWebhooks(db, actor, policy, async (tx) => {
    const { organisationId } = actor;
    const before = await findWebhook(tx, organisationId, id);
    if (!before) {
      return 'not_found';
    }
    // The same save sent twice is done.
    if (isDeepStrictEqual(before.events, events)) {
      return before;
    }
    if (!isDeepStrictEqual(before.events, was)) {
      return 'changed_meanwhile';
    }
    return writeWebhookEvents(tx, actor, id, events);
  });

/** For a caller that has read it in this transaction, with the company held. */
export async function writeWebhookEvents(
  tx: Transaction,
  actor: PeopleActor,
  id: string,
  events: WebhookEventName[],
): Promise<WebhookRow> {
  const { organisationId } = actor;
  const [row] = await tx
    .update(webhooks)
    .set({ events })
    .where(one(organisationId, id))
    .returning();
  await recordAudit(tx, actor, {
    action: 'webhook.changed',
    targetId: organisationId,
    details: { webhookHost: hostOf(row.url), webhookEvents: events },
  });
  return row;
}

/** Its messages go with it, also those that wait. */
export const removeWebhook = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  id: string,
): Promise<'removed' | WebhookRefusal> =>
  changingWebhooks(db, actor, policy, async (tx) => {
    const { organisationId } = actor;
    const [gone] = await tx.delete(webhooks).where(one(organisationId, id)).returning();
    if (!gone) {
      return 'not_found';
    }
    await recordAudit(tx, actor, {
      action: 'webhook.removed',
      targetId: organisationId,
      details: { webhookHost: hostOf(gone.url) },
    });
    return 'removed';
  });

/** Of every company, to seal them again after the server's key changed. */
export const allWebhookSecrets = (db: Database): Promise<WebhookRow[]> =>
  db.select().from(webhooks);

/** Nothing when it was sealed again meanwhile. */
export async function resealWebhookSecret(
  db: Database,
  { id, sealedSecret }: WebhookRow,
  secret: SealedKey,
): Promise<void> {
  await db
    .update(webhooks)
    .set({ sealedSecret: secret.sealedKey, sealedWith: secret.sealedWith })
    .where(and(eq(webhooks.id, id), eq(webhooks.sealedSecret, sealedSecret)));
}
