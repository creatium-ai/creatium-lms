import { allWebhooks, resealWebhook, type Database, type WebhookRow } from '@open-lms/db';
import { reasonOf } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { type SecretBox } from '../modules/secrets/secret-box.js';
import { sealedAgain } from './secrets.js';

const isOld = (box: SecretBox, { sealedWith, oldSealedWith }: WebhookRow): boolean =>
  box.isOld({ sealedWith }) || (oldSealedWith !== null && box.isOld({ sealedWith: oldSealedWith }));

/**
 * Seals the secret of every webhook again after the install key changed, so the previous one can
 * go. Also while webhooks are off, as they may be turned on later.
 */
export async function resealWebhooks(
  db: Database,
  box: SecretBox | undefined,
  log: Log,
): Promise<void> {
  if (!box) {
    return;
  }
  try {
    const old = (await allWebhooks(db)).filter((row) => isOld(box, row));
    let sealed = 0;
    for (const row of old) {
      const secrets = sealedAgain(box, row, { url: row.url, now: new Date() });
      if (secrets) {
        await resealWebhook(db, row, secrets);
        sealed += 1;
      }
    }
    if (old.length > 0) {
      const lost = old.length - sealed;
      log({ level: 'info', msg: 'webhook secrets sealed again', sealed, lost });
    }
  } catch (err) {
    log({ level: 'error', msg: 'webhook secrets not sealed again', error: reasonOf(err) });
  }
}
