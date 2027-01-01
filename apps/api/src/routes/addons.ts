import {
  addonAbout,
  addonAsks,
  addonCustom,
  addonRunsAt,
  addonToldAt,
  AddonPausedBody,
  AddonRead,
  addonTool,
  InstallAddonBody,
  InstalledAddon,
  isWithinAsks,
  LtiToolParams,
  ReadAddonBody,
  type AddonAccess,
  type AddonFile,
} from '@open-lms/contracts';
import { addonNow, installAddon, setAddonPaused, type LtiToolValues } from '@open-lms/db';
import { z } from 'zod';
import { readAddonFile } from '../addons/file.js';
import { updateShown, webhooksOf } from '../addons/update.js';
import { type Api } from '../http/route.js';
import { type LtiContext } from '../lti/context.js';
import { actorOf } from '../people/answer.js';
import * as Parts from './addon-parts.js';
import { registerAddonUpdate } from './addon-updates.js';
import { registerLessonAddons } from './lesson-addons.js';
import { forbidden, noSuchTool } from './lti-tool-refusals.js';
import { toLtiTool } from './lti-tool-shapes.js';

const { ADDONS_PATH: PATH, ADDONS_ACCESS: ACCESS } = Parts;

/** Only what was asked for, and nothing about people where the server shares nothing. */
function checkAllowed(file: AddonFile, allow: AddonAccess, mode: LtiContext['installMode']): void {
  const nothing = { fields: [], roster: 'off' as const, events: [] };
  if (!isWithinAsks(allow, mode === 'connected' ? addonAsks(file) : nothing)) {
    throw Parts.moreThanAsked();
  }
}

/** Says what the file is, before the admin is asked anything. Nothing is kept. */
function registerRead(api: Api, { db, lti, webhooks }: Parts.AddonRoutes): void {
  api.route({
    method: 'post',
    path: `${PATH}/read`,
    access: ACCESS,
    body: ReadAddonBody,
    response: AddonRead,
    errors: ['not_found', 'lti_unavailable'],
    handler: async ({ principal, body }) => {
      const context = Parts.addonContext(lti);
      const read = await readAddonFile(body.file, Parts.takesOf(context));
      if (read.kind !== 'file') {
        return read;
      }
      const about = addonAbout(read.file);
      const now = await addonNow(db(), principal.organisationId, about.domain);
      const update = now && (await updateShown(db(), read, now));
      if (now && !update) {
        return { kind: 'there' as const, name: now.tool.name };
      }
      // A webhook that stays has its secret already.
      const hasKey = webhooks.box !== undefined || (now && webhooksOf(read, now).own);
      return {
        kind: 'addon' as const,
        name: addonTool(read.file).name,
        ...about,
        ...{ runsAt: addonRunsAt(read.file), toldAt: addonToldAt(read.file) },
        ...(read.icon && { icon: read.icon }),
        asks: addonAsks(read.file),
        ...addonCustom(read.file),
        ...(context.installMode !== 'connected' && { nothingShared: true as const }),
        ...(!hasKey && { needsKey: true as const }),
        update,
      };
    },
  });
}

function registerInstall(api: Api, { db, lti, webhooks }: Parts.AddonRoutes): void {
  api.route({
    method: 'post',
    path: PATH,
    access: ACCESS,
    body: InstallAddonBody,
    response: InstalledAddon,
    status: 201,
    errors: ['not_found', 'conflict', 'lti_unavailable'],
    cacheControl: 'no-store',
    handler: async ({ principal, requestId, body: { file: text, allow } }) => {
      const context = Parts.addonContext(lti);
      const { settings, installMode } = context;
      const read = await Parts.usableFile(text, Parts.takesOf(context));
      checkAllowed(read.file, allow, installMode);
      const tool = (await Parts.toolFrom(read.file, allow, settings)) as LtiToolValues;
      const url = allow.events.length > 0 && read.file.open_lms_addon.webhook?.url;
      const webhook = url
        ? await Parts.sealedWebhook(url, allow.events, principal.organisationId, webhooks)
        : undefined;
      const addon = { ...Parts.keptOf(read), tool, webhook: webhook?.kept };
      const actor = actorOf(principal, requestId);
      const added = await installAddon(db(), actor, Parts.addonsPolicy, addon);
      if (typeof added === 'string') {
        throw Parts.addonRefused(added);
      }
      return { tool: toLtiTool(added, settings), secret: webhook?.secret };
    },
  });
}

/** An admin stops an add-on or lets it go on. Also while add-ons are off: then it is stopped anyway. */
function registerPause(api: Api, { db }: Parts.AddonRoutes): void {
  api.route({
    method: 'put',
    path: `${PATH}/:toolId/paused`,
    access: ACCESS,
    params: LtiToolParams,
    body: AddonPausedBody,
    response: z.null(),
    status: 204,
    errors: ['not_found'],
    handler: async ({ principal, requestId, params: { toolId }, body }) => {
      const actor = actorOf(principal, requestId);
      const result = await setAddonPaused(db(), actor, Parts.addonsPolicy, toolId, body);
      if (result !== 'done') {
        throw result === 'not_found' ? noSuchTool() : forbidden();
      }
      return null;
    },
  });
}

/** Outside tools that come as one file. Off until whoever runs the server lists their hosts. */
export function registerAddonRoutes(api: Api, around: Parts.AddonRoutes): void {
  registerRead(api, around);
  registerInstall(api, around);
  registerAddonUpdate(api, around);
  registerPause(api, around);
  registerLessonAddons(api, around.db, around.lti);
}
