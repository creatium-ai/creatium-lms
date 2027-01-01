import { MAX_WEBHOOKS, type Webhook } from '@open-lms/contracts';
import { type WebhookOutcome, type WebhookRefusal, type WebhookRow } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type SecretBox } from '../modules/secrets/secret-box.js';
import { openSecrets } from './secrets.js';

const conflict = (message: string, path?: string) => (): ApiError =>
  new ApiError('conflict', message, path === undefined ? undefined : [{ path, message }]);

const REFUSALS: Record<WebhookRefusal, () => ApiError> = {
  not_allowed: () => new ApiError('forbidden', 'You are not allowed to do this'),
  not_found: () => new ApiError('not_found', 'There is no such webhook'),
  too_many: conflict(`You can have up to ${MAX_WEBHOOKS} webhooks`, 'limit'),
  changed: conflict('Someone else changed this webhook, so nothing was saved', 'body.revision'),
  busy: conflict('Someone else is changing the webhooks right now. Try again.'),
};
export const noSuchWebhook = REFUSALS.not_found;
export const changedMeanwhile = REFUSALS.changed;

/** The secret cannot be opened, as the install key is another one or the row was changed by hand. */
export const needsNewSecret = conflict(
  'The secret of this webhook can no longer be read. Make a new secret first.',
  'secret',
);

const ADDRESS = 'Use an https address that is not this server, without a user name or password';
export const addressRefused = (): ApiError =>
  new ApiError('validation_failed', 'Some of the input is not valid', [
    { path: 'body.url', message: ADDRESS },
  ]);

export function rowOr(outcome: WebhookOutcome): WebhookRow {
  if (!outcome.ok) {
    throw REFUSALS[outcome.refused]();
  }
  return outcome.webhook;
}

/** Without the secret. Only the answer that made one has it. */
export function toWebhook(box: SecretBox, row: WebhookRow): Webhook {
  const secrets = openSecrets(box, row, new Date());
  const { id, url, events, withNameAndEmail, isOn, oldSecretUntil, revision } = row;
  return {
    ...{ id, url, events, withNameAndEmail, isOn, revision },
    oldSecretUntil: secrets?.[1] === undefined ? null : (oldSecretUntil?.toISOString() ?? null),
    needsNewSecret: !secrets,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
