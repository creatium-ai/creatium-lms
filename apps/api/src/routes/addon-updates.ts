import {
  addonAsks,
  InstalledAddon,
  isWithinAsks,
  UpdateAddonBody,
  type AddonAccess,
} from '@open-lms/contracts';
import { addonNow, updateAddon, type AddonNow, type WebhookEdit } from '@open-lms/db';
import { accessNow, webhooksOf, type UsableFile } from '../addons/update.js';
import { type Api } from '../http/route.js';
import { type LtiContext } from '../lti/context.js';
import { actorOf } from '../people/answer.js';
import { type Webhooks } from '../webhooks/settings.js';
import * as Parts from './addon-parts.js';
import { toLtiTool } from './lti-tool-shapes.js';

/** What it has may stay where the server shares nothing: it gets none of it there. */
function checkAllowed(
  read: UsableFile,
  now: AddonNow,
  allow: AddonAccess,
  mode: LtiContext['installMode'],
): void {
  const isAsked = isWithinAsks(allow, addonAsks(read.file));
  if (!isAsked || (mode !== 'connected' && !isWithinAsks(allow, accessNow(read, now)))) {
    throw Parts.moreThanAsked();
  }
}

/** The same address keeps its secret. Another one gets its own, as a secret opens for one address. */
async function webhookEdit(
  read: UsableFile,
  now: AddonNow,
  { events }: AddonAccess,
  webhooks: Webhooks,
): Promise<{ edit: WebhookEdit; secret?: string }> {
  const { url, own, old } = webhooksOf(read, now);
  if (own) {
    const isOff = events.length === 0;
    return { edit: isOff ? { ends: [own.id] } : { ends: [], keeps: { id: own.id, events } } };
  }
  const ends = old.map(({ id }) => id);
  if (url === undefined || events.length === 0) {
    return { edit: { ends } };
  }
  const { organisationId } = now.addon;
  const { kept, secret } = await Parts.sealedWebhook(url, events, organisationId, webhooks);
  return { edit: { ends, adds: kept }, secret };
}

/** A new file of an add-on that is there, known by its domain. */
export function registerAddonUpdate(api: Api, { db, lti, webhooks }: Parts.AddonRoutes): void {
  api.route({
    method: 'put',
    path: Parts.ADDONS_PATH,
    access: Parts.ADDONS_ACCESS,
    body: UpdateAddonBody,
    response: InstalledAddon,
    errors: ['not_found', 'conflict', 'lti_unavailable'],
    cacheControl: 'no-store',
    handler: async ({ principal, requestId, body: { file: text, allow, seen } }) => {
      const context = Parts.addonContext(lti);
      const { settings, installMode } = context;
      const read = await Parts.usableFile(text, Parts.takesOf(context));
      const about = Parts.keptOf(read);
      const now = await addonNow(db(), principal.organisationId, about.domain);
      if (now?.seen !== seen) {
        throw Parts.addonRefused('changed_meanwhile');
      }
      checkAllowed(read, now, allow, installMode);
      const values = await Parts.toolFrom(read.file, allow, settings);
      const { deepLinkUrl = null } = values;
      // Its name here is for the admins to choose. A picker the file leaves out is gone.
      const tool = { ...values, deepLinkUrl, name: now.tool.name };
      const { edit, secret } = await webhookEdit(read, now, allow, webhooks);
      const actor = actorOf(principal, requestId);
      const edited = { ...about, seen, tool, webhooks: edit };
      const updated = await updateAddon(db(), actor, Parts.addonsPolicy, edited);
      if (typeof updated === 'string') {
        throw Parts.addonRefused(updated);
      }
      return { tool: toLtiTool(updated, settings), secret };
    },
  });
}
