import { type NewWebhookSecret, type WebhookRow, type WebhookSecrets } from '@open-lms/db';
import { type SecretBox, type SecretOwner } from '../modules/secrets/secret-box.js';

/** What a secret is sealed to: copied to another company, endpoint or address it does not open. */
export type WebhookPlace = Pick<WebhookRow, 'organisationId' | 'id' | 'url'>;
export type WithSecrets = WebhookPlace & WebhookSecrets;

const ownerOf = ({ organisationId, id, url }: WebhookPlace): SecretOwner => ({
  organisationId,
  provider: id,
  secretFor: 'webhook',
  sentTo: url,
});

export function sealSecret(box: SecretBox, place: WebhookPlace, secret: string): NewWebhookSecret {
  const { sealedKey, sealedWith } = box.seal(secret, ownerOf(place));
  return { sealedSecret: sealedKey, sealedWith };
}

function openOld(box: SecretBox, webhook: WithSecrets, now: Date): string | undefined {
  const { oldSealedSecret, oldSealedWith, oldSecretUntil } = webhook;
  if (oldSealedSecret === null || oldSealedWith === null || oldSecretUntil === null) {
    return undefined;
  }
  const sealed = { sealedKey: oldSealedSecret, sealedWith: oldSealedWith };
  return oldSecretUntil > now ? box.open(sealed, ownerOf(webhook)) : undefined;
}

/**
 * What to sign with now: the secret, and the one before it while that lasts. Undefined when the
 * secret cannot be opened: the admin then has to make a new one.
 */
export function openSecrets(
  box: SecretBox,
  webhook: WithSecrets,
  now: Date,
): [string, ...string[]] | undefined {
  const { sealedSecret, sealedWith } = webhook;
  const secret = box.open({ sealedKey: sealedSecret, sealedWith }, ownerOf(webhook));
  if (secret === undefined) {
    return undefined;
  }
  const old = openOld(box, webhook, now);
  return old === undefined ? [secret] : [secret, old];
}

/** The same secrets, sealed for this address with the key of today. Undefined as above. */
export function sealedAgain(
  box: SecretBox,
  webhook: WithSecrets,
  { url, now }: { url: string; now: Date },
): WebhookSecrets | undefined {
  const secrets = openSecrets(box, webhook, now);
  if (!secrets) {
    return undefined;
  }
  const [secret, old] = secrets.map((one) => sealSecret(box, { ...webhook, url }, one));
  return {
    ...secret,
    oldSealedSecret: old?.sealedSecret ?? null,
    oldSealedWith: old?.sealedWith ?? null,
    oldSecretUntil: old ? webhook.oldSecretUntil : null,
  };
}
