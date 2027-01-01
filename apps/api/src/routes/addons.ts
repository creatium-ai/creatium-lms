import { randomUUID } from 'node:crypto';
import {
  addonAbout,
  addonAsks,
  addonCustom,
  AddonPausedBody,
  AddonRead,
  addonTool,
  InstallAddonBody,
  InstalledAddon,
  isWithinAsks,
  LtiToolParams,
  ReadAddonBody,
  WEBHOOK_LIMITS,
  type AddonAccess,
  type AddonFile,
} from '@open-lms/contracts';
import {
  findAddonByDomain,
  installAddon,
  setAddonPaused,
  type AddonRefusal,
  type Database,
  type LtiToolValues,
} from '@open-lms/db';
import { z } from 'zod';
import { readAddonFile, type WrongFile } from '../addons/file.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { type LtiContext } from '../lti/context.js';
import { actorOf, refusalOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';
import { newWebhookSecret, webhookSecretOwner } from '../webhooks/message.js';
import { checkedWebhookUrl, webhookBox, type Webhooks } from '../webhooks/settings.js';
import { inOrder } from '../webhooks/shown.js';
import { registerLessonAddons } from './lesson-addons.js';
import { forbidden, noSuchTool } from './lti-tool-refusals.js';
import { toLtiTool, toToolValues } from './lti-tool-shapes.js';

const PATH = '/admin/lti/addons';
const ACCESS = 'platform.manage';
const policy = peoplePolicy(ACCESS);

interface Around {
  db: () => Database;
  lti: () => LtiContext;
  webhooks: Webhooks;
}

/** The LTI of a server whose runner allows add-ons. */
function contextOf(lti: Around['lti']): LtiContext {
  const context = lti();
  if (context.addonHosts.length === 0) {
    throw new ApiError('not_found', 'Add-ons are not switched on for this server');
  }
  return context;
}

const conflict = (path: string, message: string) =>
  new ApiError('conflict', message, [{ path, message }]);

function refusedFile(read: WrongFile): ApiError {
  if (read.kind === 'not_listed') {
    const hosts = read.hosts.join(', ');
    return conflict('hosts', `Whoever runs this server has not allowed: ${hosts}`);
  }
  const at = read.parts.length > 0 ? read.parts : ['file'];
  const details = at.map((path) => ({ path: `file.${path}`, message: 'Missing or not right' }));
  return new ApiError('validation_failed', 'This file is not an add-on we can use', details);
}

const REFUSALS: Partial<Record<AddonRefusal, () => ApiError>> = {
  there: () => conflict('there', 'This add-on is installed already'),
  already_there: () => conflict('webhook', 'The address of its webhook is in the list already'),
  too_many: () =>
    conflict('limit', `A company can have ${WEBHOOK_LIMITS.webhooks} webhooks at most`),
};

/** Only what was asked for, and nothing about people where the server shares nothing. */
function checkAllowed(file: AddonFile, allow: AddonAccess, mode: LtiContext['installMode']): void {
  const nothing = { fields: [], roster: 'off' as const, events: [] };
  if (!isWithinAsks(allow, mode === 'connected' ? addonAsks(file) : nothing)) {
    const message = 'This is more than the add-on asks for, or more than this server shares';
    throw new ApiError('validation_failed', message, [{ path: 'allow', message }]);
  }
}

/** The webhook as it is kept, and the secret to show once. Nothing when no event is allowed. */
async function webhookOf(
  file: AddonFile,
  allow: AddonAccess,
  organisationId: string,
  webhooks: Webhooks,
) {
  const asked = file.open_lms_addon.webhook;
  if (!asked || allow.events.length === 0) {
    return undefined;
  }
  const box = webhookBox(webhooks);
  const url = await checkedWebhookUrl(asked.url, webhooks.resolve);
  const id = randomUUID();
  const secret = newWebhookSecret();
  const sealed = box.seal(secret, webhookSecretOwner({ organisationId, webhookId: id, url }));
  const events = inOrder(allow.events);
  return { secret, kept: { id, url, events, secret: sealed, limit: WEBHOOK_LIMITS.webhooks } };
}

/** Says what the file is, before the admin is asked anything. Nothing is kept. */
function registerRead(api: Api, { db, lti, webhooks }: Around): void {
  api.route({
    method: 'post',
    path: `${PATH}/read`,
    access: ACCESS,
    body: ReadAddonBody,
    response: AddonRead,
    errors: ['not_found', 'lti_unavailable'],
    handler: async ({ principal, body }) => {
      const { addonHosts, installMode } = contextOf(lti);
      const read = await readAddonFile(body.file, addonHosts);
      if (read.kind !== 'file') {
        return read;
      }
      const about = addonAbout(read.file);
      const there = await findAddonByDomain(db(), principal.organisationId, about.domain);
      if (there) {
        return { kind: 'there' as const, name: there.name };
      }
      return {
        kind: 'addon' as const,
        name: addonTool(read.file).name,
        ...about,
        ...(read.icon && { icon: read.icon }),
        asks: addonAsks(read.file),
        ...addonCustom(read.file),
        ...(installMode !== 'connected' && { nothingShared: true as const }),
        ...(!webhooks.box && { needsKey: true as const }),
      };
    },
  });
}

/** The file is read and checked again: what the page showed is not taken for granted. */
function registerInstall(api: Api, { db, lti, webhooks }: Around): void {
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
      const { settings, addonHosts, installMode } = contextOf(lti);
      const read = await readAddonFile(text, addonHosts);
      if (read.kind !== 'file') {
        throw refusedFile(read);
      }
      const { file } = read;
      checkAllowed(file, allow, installMode);
      const allowed = { allowedFields: allow.fields, roster: allow.roster };
      const tool = await toToolValues({ ...addonTool(file), ...allowed }, settings);
      const webhook = await webhookOf(file, allow, principal.organisationId, webhooks);
      const added = await installAddon(db(), actorOf(principal, requestId), policy, {
        ...{ ...addonAbout(file), hosts: read.hosts, icon: read.icon, asked: addonAsks(file) },
        ...{ tool: tool as LtiToolValues, webhook: webhook?.kept },
      });
      if (typeof added === 'string') {
        throw REFUSALS[added]?.() ?? refusalOf('not_allowed');
      }
      return { tool: toLtiTool(added, settings), secret: webhook?.secret };
    },
  });
}

/** An admin stops an add-on or lets it go on. Also while add-ons are off: then it is stopped anyway. */
function registerPause(api: Api, { db }: Around): void {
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
      const result = await setAddonPaused(db(), actor, policy, toolId, body);
      if (result !== 'done') {
        throw result === 'not_found' ? noSuchTool() : forbidden();
      }
      return null;
    },
  });
}

/** Outside tools that come as one file. Off until whoever runs the server lists their hosts. */
export function registerAddonRoutes(api: Api, around: Around): void {
  registerRead(api, around);
  registerInstall(api, around);
  registerPause(api, around);
  registerLessonAddons(api, around.db, around.lti);
}
