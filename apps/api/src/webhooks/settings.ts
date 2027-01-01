import { lookup } from 'node:dns';
import { allWebhookSecrets, resealWebhookSecret, type Database } from '@open-lms/db';
import { ApiError, reasonOf } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { AddressNotAllowed, checkedLookup, mayCall } from '../lti/tool-address.js';
import { INSTALL_KEY_VAR } from '../modules/secrets/install-key.js';
import { type SecretBox } from '../modules/secrets/secret-box.js';
import { webhookSecretOwner } from './message.js';
import { hostAsNumbers, WEBHOOK_RULES, type Post } from './post.js';

export interface Webhooks {
  /** Keeps the secrets. Without it no webhook can be added and nothing is sent. */
  box?: SecretBox;
  /** The hosts of the add-ons that may be told something. Left out: none is. */
  addonHosts?: readonly string[];
  /** Stand in for the network in tests. */
  post?: Post;
  resolve?: typeof lookup;
}

export function webhookBox({ box }: Webhooks): SecretBox {
  if (!box) {
    const message = `Ask whoever runs this install to set ${INSTALL_KEY_VAR} before you add a webhook.`;
    throw new ApiError('conflict', message, [{ path: INSTALL_KEY_VAR, message }]);
  }
  return box;
}

const refused = (message: string) =>
  new ApiError('validation_failed', message, [{ path: 'body.url', message }]);

/**
 * The address as it is kept, or a refusal when it leads to this server or a private network. A name
 * that is not known yet is taken: every message checks it again, and a test shows how it goes.
 */
export async function checkedWebhookUrl(text: string, resolve = lookup): Promise<string> {
  const url = new URL(text);
  const numbers = hostAsNumbers(url.href);
  const allowed =
    numbers === undefined
      ? await leadsOutside(url.hostname, resolve)
      : mayCall(numbers, WEBHOOK_RULES);
  if (!allowed) {
    throw refused('This address is inside a private network. Use one that is on the internet.');
  }
  return url.href;
}

const leadsOutside = (host: string, resolve: typeof lookup): Promise<boolean> =>
  new Promise((answer) => {
    checkedLookup(WEBHOOK_RULES, resolve)(host, { all: true }, (error) =>
      answer(!(error instanceof AddressNotAllowed)),
    );
  });

/** Seals every secret again after the install key changed, so the previous one can go. */
export async function resealWebhooks(db: Database, { box }: Webhooks, log: Log): Promise<void> {
  if (!box) {
    return;
  }
  try {
    for (const row of await allWebhookSecrets(db)) {
      const sealed = { sealedKey: row.sealedSecret, sealedWith: row.sealedWith };
      const owner = webhookSecretOwner({ ...row, webhookId: row.id });
      const secret = box.isOld(sealed) ? box.open(sealed, owner) : undefined;
      if (secret !== undefined) {
        await resealWebhookSecret(db, row, box.seal(secret, owner));
      }
    }
  } catch (err) {
    log({ level: 'error', msg: 'webhook secrets not sealed again', error: reasonOf(err) });
  }
}
