import {
  companiesOfWebhooks,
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
import { webhookBody, webhookHeaders } from './message.js';
import { webhookPost, type Post, type Posted } from './post.js';
import { openSecrets } from './secrets.js';
import { type Webhooks } from './settings.js';

const EVERY_MS = 60_000;
/** A round ends before the next one is due. What is left waits for it. */
const ROUND_MS = 45_000;
/** Addresses told at the same time, so that one that does not answer holds up none of the others. */
const LANES = 10;
/** How many of them one company has at the same time. */
const COMPANY_LANES = 2;
/** How long an address is told before the others have their turn. */
const SHARE_MS = 5_000;
/** Messages sent to one address at the same time. */
const BATCH = 10;

interface Sending {
  db: Database;
  box: SecretBox;
  post: Post;
  addonHosts?: readonly string[];
  now?: () => number;
}

async function tried(
  { box, post, now = Date.now }: Sending,
  taken: TakenDelivery,
): Promise<Posted> {
  const { id, url } = taken;
  const at = now();
  const secrets = openSecrets(box, taken, at);
  if (!secrets) {
    return { failure: 'SECRET_LOST' };
  }
  const body = webhookBody(taken);
  return post(url, { headers: webhookHeaders({ id, body, secrets }, at), body });
}

/** Sends one message that this server took, and writes how it went. */
export async function deliver(sending: Sending, taken: TakenDelivery) {
  const outcome = await tried(sending, taken);
  return { arrived: !outcome.failure, row: await noteWebhookDelivery(sending.db, taken, outcome) };
}

/**
 * The messages of one address, until there are none, one did not arrive, or the time is over. Says
 * whether there may be more.
 */
async function tellOne(
  sending: Sending,
  webhookId: string,
  mayGoOn: () => boolean,
): Promise<boolean> {
  while (mayGoOn()) {
    const batch = await takeWebhookDeliveries(sending.db, webhookId, BATCH, sending.addonHosts);
    const sent = await Promise.all(batch.map((taken) => deliver(sending, taken)));
    // An address that is down is left alone until the next round.
    if (batch.length < BATCH || sent.some(({ arrived }) => !arrived)) {
      return false;
    }
  }
  return true;
}

/** The addresses that wait for a turn, and how many lanes each company has now. */
class Turns {
  private readonly busy = new Map<string, number>();

  constructor(
    private readonly waiting: string[],
    private readonly companies: ReadonlyMap<string, string>,
  ) {}

  /** The first one whose company has a lane left. */
  next(): string | undefined {
    const at = this.waiting.findIndex((id) => this.lanesOf(id) < COMPANY_LANES);
    const [id] = at < 0 ? [] : this.waiting.splice(at, 1);
    this.count(id, 1);
    return id;
  }

  /** Its lane is free. With more to send it goes behind the others. */
  end(id: string, hasMore: boolean): void {
    this.count(id, -1);
    if (hasMore) {
      this.waiting.push(id);
    }
  }

  private companyOf = (id: string): string => this.companies.get(id) ?? id;
  private lanesOf = (id: string): number => this.busy.get(this.companyOf(id)) ?? 0;
  private count(id: string | undefined, change: number): void {
    if (id !== undefined) {
      this.busy.set(this.companyOf(id), this.lanesOf(id) + change);
    }
  }
}

/**
 * One round over every address with something to send. Each company has its own share of a round.
 * Safe on several servers at once.
 */
export async function sendWebhooks(sending: Sending, mayGoOn: () => boolean): Promise<void> {
  const { now = Date.now } = sending;
  const ids = await webhooksToSend(sending.db, sending.addonHosts);
  const turns = new Turns(ids, await companiesOfWebhooks(sending.db, ids));
  const lane = async () => {
    for (let id = turns.next(); id !== undefined && mayGoOn(); id = turns.next()) {
      const until = now() + SHARE_MS;
      turns.end(id, await tellOne(sending, id, () => mayGoOn() && now() < until));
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
  { box, addonHosts, post = webhookPost(), now }: Webhooks,
  log: Log,
  everyMs = EVERY_MS,
) {
  let stopped = false;
  const work = async () => {
    const until = Date.now() + ROUND_MS;
    if (box) {
      const sending = { db, box, post, addonHosts, now };
      await sendWebhooks(sending, () => !stopped && Date.now() < until);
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
