import { type SealedKey, type TakenDelivery } from '@open-lms/db';
import { type SecretBox, type SecretOwner } from '../modules/secrets/secret-box.js';
import { webhookSecretOwner } from './message.js';

/** How long the secret before a new one signs too, so that the other system has time to change. */
export const OLD_SECRET_MS = 24 * 60 * 60 * 1000;

type Sealed = Pick<
  TakenDelivery,
  | 'organisationId'
  | 'webhookId'
  | 'url'
  | 'sealedSecret'
  | 'sealedWith'
  | 'oldSealedSecret'
  | 'oldSealedWith'
>;

const currentOf = ({ sealedSecret: sealedKey, sealedWith }: Sealed): SealedKey => ({
  sealedKey,
  sealedWith,
});
const oldOf = ({
  oldSealedSecret: sealedKey,
  oldSealedWith: sealedWith,
}: Sealed): SealedKey | undefined =>
  sealedKey === null || sealedWith === null ? undefined : { sealedKey, sealedWith };

/**
 * What to sign with now: the secret, and the one before it while that lasts. Nothing when the secret
 * does not open: an admin then has to make a new one.
 */
export function openSecrets(
  box: SecretBox,
  webhook: Sealed & Pick<TakenDelivery, 'oldSecretUntil'>,
  now: number,
): string[] | undefined {
  const owner = webhookSecretOwner(webhook);
  const secret = box.open(currentOf(webhook), owner);
  if (secret === undefined) {
    return undefined;
  }
  const { oldSecretUntil: until } = webhook;
  const old = until !== null && Date.parse(until) > now ? oldOf(webhook) : undefined;
  const oldSecret = old && box.open(old, owner);
  return oldSecret === undefined ? [secret] : [secret, oldSecret];
}

/** Nothing when it is sealed with the key of today, or does not open. */
function again(box: SecretBox, sealed: SealedKey, owner: SecretOwner): SealedKey | undefined {
  const secret = box.isOld(sealed) ? box.open(sealed, owner) : undefined;
  return secret === undefined ? undefined : box.seal(secret, owner);
}

/** Both secrets sealed with the key of today, as far as they are not. */
export function sealedAgain(box: SecretBox, webhook: Sealed) {
  const owner = webhookSecretOwner(webhook);
  const old = oldOf(webhook);
  return {
    secret: again(box, currentOf(webhook), owner),
    oldSecret: old && again(box, old, owner),
  };
}
