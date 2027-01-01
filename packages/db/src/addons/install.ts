import { recordAudit } from '../audit.js';
import { registerLtiTool } from '../lti/add-tool.js';
import { type LtiToolRow, type LtiToolValues } from '../lti/tools.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { ltiAddons } from '../schema.js';
import { type Database } from '../sign-in.js';
import {
  changingWebhooks,
  insertWebhook,
  noRoomFor,
  type NewWebhook,
  type WebhookRefusal,
} from '../webhooks/settings.js';
import { findAddonByDomain, type AddonRow } from './read.js';

export type NewAddon = Pick<AddonRow, 'domain' | 'hosts' | 'maker' | 'asked'> & {
  description?: string;
  icon?: string;
  /** With only what the admin allowed of what was asked. */
  tool: LtiToolValues;
  /** Left out when no event was allowed. */
  webhook?: Omit<NewWebhook, 'toolId' | 'directoryIds'>;
};
export type AddonRefusal = 'not_allowed' | 'there' | WebhookRefusal;

/** The tool, its webhook and who makes it, all or nothing. What was agreed to is in the log. */
export const installAddon = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  { tool: values, webhook, ...about }: NewAddon,
): Promise<LtiToolRow | AddonRefusal> =>
  changingWebhooks(db, actor, policy, async (tx) => {
    const { organisationId } = actor;
    // Asked before anything is written. The company is held, so the answers stay true.
    if (await findAddonByDomain(tx, organisationId, about.domain)) {
      return 'there';
    }
    const refused = webhook && (await noRoomFor(tx, organisationId, webhook));
    if (refused) {
      return refused;
    }
    const tool = await registerLtiTool(tx, actor, values);
    await tx.insert(ltiAddons).values({ ...about, toolId: tool.id, organisationId });
    await recordAudit(tx, actor, {
      action: 'addon.installed',
      targetId: tool.id,
      details: {
        addonDomain: about.domain,
        toldFields: tool.allowedFields,
        readsPeople: tool.roster,
      },
    });
    if (webhook) {
      await insertWebhook(tx, actor, { ...webhook, toolId: tool.id });
    }
    return tool;
  });
