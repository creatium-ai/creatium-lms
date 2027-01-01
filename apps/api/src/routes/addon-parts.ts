import { randomUUID } from 'node:crypto';
import {
  addonAbout,
  addonAsks,
  addonTool,
  WEBHOOK_LIMITS,
  type AddonAccess,
  type AddonFile,
} from '@open-lms/contracts';
import { type AddonRefusal, type Database } from '@open-lms/db';
import { readAddonFile, type Takes, type WrongFile } from '../addons/file.js';
import { type UsableFile } from '../addons/update.js';
import { ApiError } from '../errors.js';
import { type LtiContext } from '../lti/context.js';
import { type LtiSettings } from '../lti/settings.js';
import { refusalOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';
import { newWebhookSecret, webhookSecretOwner } from '../webhooks/message.js';
import { checkedWebhookUrl, webhookBox, type Webhooks } from '../webhooks/settings.js';
import { inOrder } from '../webhooks/shown.js';
import { toToolValues } from './lti-tool-shapes.js';

export const ADDONS_PATH = '/admin/lti/addons';
export const ADDONS_ACCESS = 'platform.manage';
export const addonsPolicy = peoplePolicy(ADDONS_ACCESS);

export interface AddonRoutes {
  db: () => Database;
  lti: () => LtiContext;
  webhooks: Webhooks;
}

/** The LTI of a server whose runner allows add-ons. */
export function addonContext(lti: AddonRoutes['lti']): LtiContext {
  const context = lti();
  if (context.addonHosts.length === 0) {
    throw new ApiError('not_found', 'Add-ons are not switched on for this server');
  }
  return context;
}

/** Which files this server takes. */
export const takesOf = ({ addonHosts, settings }: LtiContext): Takes => ({
  listed: addonHosts,
  allowHttp: settings.allowHttpTools,
});

const conflict = (path: string, message: string) =>
  new ApiError('conflict', message, [{ path, message }]);

function refusedFile(read: WrongFile): ApiError {
  if (read.kind === 'not_listed') {
    const hosts = read.hosts.join(', ');
    return conflict('hosts', `Whoever runs this server has not allowed: ${hosts}`);
  }
  const at = read.parts.length > 0 ? read.parts : ['file'];
  const message = read.kind === 'not_https' ? 'Use an https address' : 'Missing or not right';
  const details = at.map((path) => ({ path: `file.${path}`, message }));
  return new ApiError('validation_failed', 'This file is not an add-on we can use', details);
}

/** The file is read and checked again: what the page showed is not taken for granted. */
export async function usableFile(text: string, takes: Takes): Promise<UsableFile> {
  const read = await readAddonFile(text, takes);
  if (read.kind !== 'file') {
    throw refusedFile(read);
  }
  return read;
}

const REFUSALS: Partial<Record<AddonRefusal, () => ApiError>> = {
  there: () => conflict('there', 'This add-on is installed already'),
  already_there: () => conflict('webhook', 'The address of its webhook is in the list already'),
  too_many: () =>
    conflict('limit', `A company can have ${WEBHOOK_LIMITS.webhooks} webhooks at most`),
  changed_meanwhile: () => conflict('seen', 'This add-on was changed since the file was read'),
};
export const addonRefused = (refusal: AddonRefusal): ApiError =>
  REFUSALS[refusal]?.() ?? refusalOf('not_allowed');

export const moreThanAsked = (): ApiError => {
  const message = 'This is more than the add-on asks for, or more than this server shares';
  return new ApiError('validation_failed', message, [{ path: 'allow', message }]);
};

/** A webhook as it is kept, and the secret to show once. */
export async function sealedWebhook(
  url: string,
  events: AddonAccess['events'],
  organisationId: string,
  webhooks: Webhooks,
) {
  const box = webhookBox(webhooks);
  const checked = await checkedWebhookUrl(url, webhooks.resolve);
  const id = randomUUID();
  const secret = newWebhookSecret();
  const owner = webhookSecretOwner({ organisationId, webhookId: id, url: checked });
  const limit = WEBHOOK_LIMITS.webhooks;
  const kept = {
    id,
    url: checked,
    events: inOrder(events),
    secret: box.seal(secret, owner),
    limit,
  };
  return { secret, kept };
}

/** What the file says of its tool, each address checked, with what the admin allowed. */
export const toolFrom = (file: AddonFile, { fields, roster }: AddonAccess, settings: LtiSettings) =>
  toToolValues({ ...addonTool(file), allowedFields: fields, roster }, settings);

/** What is kept of the file itself, to compare the next one with. */
export const keptOf = ({ file, hosts, icon }: UsableFile) => ({
  ...addonAbout(file),
  ...{ hosts, icon, asked: addonAsks(file) },
});
