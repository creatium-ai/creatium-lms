import {
  endLateWebhookDeliveries,
  noteWebhookDelivery,
  removeOldWebhookDeliveries,
  takeWebhookDeliveries,
  webhooksToSend,
  type Database,
  type TakenDelivery,
} from '@open-lms/db';
import { type Log } from '../http/request-context.js';
import { jobSchedule } from '../jobs/track.js';
import { type SecretBox } from '../modules/secrets/secret-box.js';
import { webhookBody, webhookHeaders, webhookSecretOwner } from './message.js';
import { webhookPost, type Post, type Posted } from './post.js';
import { type Webhooks } from './settings.js';

const EVERY_MS = 60_000;
/** A round ends before the next one is due. What is left waits for it. */
const ROUND_MS = 45_000;
/** Addresses told at the same time, so that one that does not answer holds up none of the others. */
const LANES = 10;
/** Messages sent to one address at the same time. */
const BATCH = 10;

interface Sending {
  db: Database;
  box: SecretBox;
  post: Post;
  addonHosts?: readonly string[];
}

async function tried({ box, post }: Sending, taken: TakenDelivery): Promise<Posted> {
  const { id, url, sealedSecret: sealedKey, sealedWith } = taken;
  const secret = box.open({ sealedKey, sealedWith }, webhookSecretOwner(taken));
  if (secret === undefined) {
    return { failure: 'SECRET_LOST' };
  }
  const body = webhookBody(taken);
  return post(url, { headers: webhookHeaders({ id, body, secret }), body });
}

/** Sends one message that this server took, and writes how it went. */
export async function deliver(sending: Sending, taken: TakenDelivery) {
  const outcome = await tried(sending, taken);
  return { arrived: !outcome.failure, row: await noteWebhookDelivery(sending.db, taken, outcome) };
}

/** The messages of one address, until there are none, one did not arrive, or the time is over. */
async function tellOne(sending: Sending, webhookId: string, mayGoOn: () => boolean) {
  while (mayGoOn()) {
    const batch = await takeWebhookDeliveries(sending.db, webhookId, BATCH, sending.addonHosts);
    const sent = await Promise.all(batch.map((taken) => deliver(sending, taken)));
    // An address that is down is left alone until the next round.
    if (batch.length < BATCH || sent.some(({ arrived }) => !arrived)) {
      return;
    }
  }
}

/** One round over every address with something to send. Safe on several servers at once. */
export async function sendWebhooks(sending: Sending, mayGoOn: () => boolean): Promise<void> {
  const ids = await webhooksToSend(sending.db, sending.addonHosts);
  const lane = async () => {
    for (let id = ids.pop(); id !== undefined && mayGoOn(); id = ids.pop()) {
      await tellOne(sending, id, mayGoOn);
    }
  };
  await Promise.all(Array.from({ length: LANES }, lane));
}

/**
 * Looks each minute. An address that does not answer is not a failure of this job: its admin sees
 * it beside the address.
 */
export function startWebhooks(
  db: Database,
  { box, addonHosts, post = webhookPost() }: Webhooks,
  log: Log,
  everyMs = EVERY_MS,
) {
  let stopped = false;
  const work = async () => {
    const until = Date.now() + ROUND_MS;
    if (box) {
      await sendWebhooks({ db, box, post, addonHosts }, () => !stopped && Date.now() < until);
    }
    const late = await endLateWebhookDeliveries(db);
    if (late > 0) {
      log({ level: 'warn', msg: 'webhook messages given up', late });
    }
    await removeOldWebhookDeliveries(db);
  };
  const stop = jobSchedule({ db, name: 'webhooks', log, work, everyMs });
  return () => {
    stopped = true;
    return stop();
  };
}
