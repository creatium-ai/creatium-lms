import { isDeepStrictEqual } from 'node:util';
import { eq } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { type WebhookEventName } from '../audit-webhooks.js';
import { type LtiToolRow, type LtiToolValues, writeTool } from '../lti/write-tool.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { ltiAddons, ltiTools } from '../schema.js';
import { type Database } from '../sign-in.js';
import { removeWebhooksOfTool } from '../webhooks/of-tool.js';
import {
  changingWebhooks,
  insertWebhook,
  noRoomFor,
  type WebhookRefusal,
  writeWebhookEvents,
} from '../webhooks/settings.js';
import { type NewAddon } from './install.js';
import { holdWhatOpens, moveLessons } from './move-lessons.js';
import { addonNow, type AddonNow } from './now.js';

/** What becomes of its webhooks. Each is one of those that were seen. */
export interface WebhookEdit {
  /** Goes, with what waits for it. */
  ends: string[];
  /** Stays, with its secret. */
  keeps?: { id: string; events: WebhookEventName[] };
  adds?: NewAddon['webhook'];
}

export type AddonEdit = Omit<NewAddon, 'tool' | 'webhook'> & {
  /** Of the add-on as the admin saw it. */
  seen: string;
  tool: Partial<LtiToolValues>;
  webhooks: WebhookEdit;
};

/** Held, so that no other change of the tool comes between. It may be gone since it was seen. */
async function heldNow(
  tx: Transaction,
  organisationId: string,
  { domain, seen }: Pick<AddonEdit, 'domain' | 'seen'>,
): Promise<AddonNow | undefined> {
  const before = await addonNow(tx, organisationId, domain);
  if (!before) {
    return undefined;
  }
  await holdWhatOpens(tx, before.tool);
  await tx
    .select({ id: ltiTools.id })
    .from(ltiTools)
    .where(eq(ltiTools.id, before.tool.id))
    .for('update');
  const now = await addonNow(tx, organisationId, domain);
  return now?.seen === seen ? now : undefined;
}

/** Asked before anything is written. What ends leaves its place to what comes. */
const webhookRefused = async (tx: Transaction, organisationId: string, edit: WebhookEdit) =>
  edit.adds &&
  (await noRoomFor(tx, organisationId, {
    url: edit.adds.url,
    limit: edit.adds.limit + edit.ends.length,
  }));

async function changeWebhooks(
  tx: Transaction,
  actor: PeopleActor,
  { tool, webhooks }: AddonNow,
  { ends, keeps, adds }: WebhookEdit,
): Promise<void> {
  if (ends.length > 0) {
    await removeWebhooksOfTool(tx, actor, tool.id, ends);
  }
  const kept = webhooks.find(({ id }) => id === keeps?.id);
  if (kept && keeps && !isDeepStrictEqual(kept.events, keeps.events)) {
    await writeWebhookEvents(tx, actor, kept.id, keeps.events);
  }
  if (adds) {
    await insertWebhook(tx, actor, { ...adds, toolId: tool.id });
  }
}

/**
 * Brings an add-on to what its new file says, all or nothing. It keeps its name, its ids, its
 * lessons and its pause. What was agreed to is in the log.
 */
export const updateAddon = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  { tool: values, webhooks, seen, ...about }: AddonEdit,
): Promise<LtiToolRow | WebhookRefusal> =>
  changingWebhooks(db, actor, policy, async (tx) => {
    const { organisationId } = actor;
    const now = await heldNow(tx, organisationId, { domain: about.domain, seen });
    if (!now) {
      return 'changed_meanwhile';
    }
    const refused = await webhookRefused(tx, organisationId, webhooks);
    if (refused) {
      return refused;
    }
    const tool = await writeTool(tx, actor, now.tool, values);
    await moveLessons(tx, now.tool, tool.targetLinkUri);
    const { description = null, icon = null, ...rest } = about;
    await tx
      .update(ltiAddons)
      .set({ ...rest, description, icon })
      .where(eq(ltiAddons.toolId, tool.id));
    await recordAudit(tx, actor, {
      action: 'addon.updated',
      targetId: tool.id,
      details: {
        addonDomain: about.domain,
        toldFields: tool.allowedFields,
        readsPeople: tool.roster,
      },
    });
    await changeWebhooks(tx, actor, now, webhooks);
    return tool;
  });
