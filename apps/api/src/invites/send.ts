import { INVITE_LIMITS, type MailOutcome } from '@open-lms/contracts';
import {
  beginInviteMail,
  findOpenInvite,
  recordInviteMail,
  requireOpenCompany,
  type Database,
} from '@open-lms/db';
import { type Log } from '../http/request-context.js';
import { inviteMessage } from '../mail/invite-message.js';
import { type MailResult } from '../mail/mailer.js';
import { type CompanyLook } from './company-look.js';
import { companiesSignUp } from '../my-lms/settings.js';
import { ensureAccounts, ensureForMail, personFor } from './account-step.js';
import { inviteUrl, type LinkSecret } from './link.js';
import { mayStartMail } from './mail-deadline.js';
import { type ReadySetup } from './setup.js';

export interface InviteDeps {
  db: Database;
  setup: ReadySetup;
  log: Log;
}

/** Who the mails of one request are from. */
export interface Sender {
  organisationId: string;
  organisationName: string;
  inviterName?: string;
  /** The company's own address and look, on an install where companies have an address. */
  company?: CompanyLook;
}

export interface ToSend {
  sentAt: Date;
  inviteId: string;
  personId: string;
  email: string;
  secret: LinkSecret;
  /** The names of the roles they hold. */
  roles: readonly string[];
  /** Whether one of those needs a one-time code. */
  secondStep: boolean;
  /** What the LMS calls them; left out for someone it has no name of. */
  displayName?: string;
  /** Whether they can sign in already. For their mail alone: whoever invited is not told. */
  hasAccount?: boolean;
}

/**
 * `link` only when no mail went out, so whoever invited can pass it on by hand. Never on an
 * install where strangers run LMSs of their own: holding the link of an address that has no account
 * yet is enough to choose its password, and the same account then opens an LMS that waits for that
 * address, whether or not accounts are shared.
 */
export interface Sent {
  mail: MailOutcome;
  unsure?: true;
  link?: string;
}

const isUnsure = (result: MailResult): boolean =>
  result.outcome === 'failed' && result.unsure === true;

// Mails one link and writes down how it went. Logs ids only: never the address or the link.
async function mailInvite(deps: InviteDeps, from: Sender, item: ToSend): Promise<MailResult> {
  const { db, setup, log } = deps;
  const { inviteId, personId, email, secret, roles, secondStep, hasAccount } = item;
  const choosesPassword = setup.accounts.firstPassword !== undefined;
  const result = await setup.mailer.send({
    to: email,
    ...inviteMessage({
      organisationName: from.organisationName,
      inviterName: from.inviterName,
      recipientEmail: email,
      inviteUrl: inviteUrl(setup.webOrigin, secret, from.company?.slug),
      logo: from.company?.logo,
      primaryColor: from.company?.color,
      expiresInDays: INVITE_LIMITS.expiryDays,
      joining: { roles, secondStep, choosesPassword, hasAccount },
    }),
  });
  // Without an answer nothing is written down, which keeps the next one back for its minute.
  if (!isUnsure(result)) {
    await recordInviteMail(db, { inviteId, tokenHash: secret.hash }, result.outcome);
  }
  if (result.outcome === 'sent') {
    log({ level: 'info', msg: 'invite sent', personId, inviteId });
  }
  if (result.outcome === 'failed') {
    log({ level: 'warn', msg: 'invite mail failed', personId, inviteId, reason: result.reason });
  }
  return result;
}

// Canceled, or given another link or address, since this link was made: it opens nothing.
const GONE: MailResult = { outcome: 'failed', reason: 'NO_INVITE' };
const LATE: MailResult = { outcome: 'failed', reason: 'DEADLINE', unsure: true };

/** Whether the link still opens something. If so, its mail counts as begun. */
async function begins({ db }: InviteDeps, { inviteId, secret }: ToSend): Promise<boolean> {
  const { hash: tokenHash } = secret;
  return (
    (await findOpenInvite(db, tokenHash, new Date())) !== undefined &&
    (await beginInviteMail(db, { inviteId, tokenHash }))
  );
}

/**
 * One mail, answered within `ms` whatever the mail server does. A mail that is still on its way
 * then is answered as one that may arrive. How it really went is written down when it is known: the
 * request does not have to be there for that.
 */
async function mailWithin(
  deps: InviteDeps,
  from: Sender,
  item: ToSend,
  ms: number,
): Promise<MailResult> {
  // A company closed while provisioning accounts must receive neither a mail nor a fallback link.
  await requireOpenCompany(deps.db, from.organisationId);
  const { personId, inviteId } = item;
  if (!mayStartMail(item.sentAt, Date.now())) {
    return skip(deps, item);
  }
  if (!(await begins(deps, item))) {
    deps.log({ level: 'info', msg: 'invite mail left out', personId, inviteId });
    return GONE;
  }
  // Waiting for the database to record the start can itself take us past the deadline.
  if (!mayStartMail(item.sentAt, Date.now())) {
    return skip(deps, item);
  }
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<MailResult>((resolve) => {
    timer = setTimeout(() => {
      deps.log({
        level: 'warn',
        msg: 'invite mail failed',
        personId,
        inviteId,
        reason: 'DEADLINE',
      });
      resolve(LATE);
    }, ms);
  });
  const mailed = mailInvite(deps, from, item).catch((): MailResult => {
    return { outcome: 'failed', reason: 'ERROR', unsure: true };
  });
  try {
    return await Promise.race([mailed, late]);
  } finally {
    clearTimeout(timer);
  }
}

function toSent({ setup }: InviteDeps, from: Sender, item: ToSend, result: MailResult): Sent {
  const { outcome } = result;
  if (result === GONE) {
    return { mail: outcome };
  }
  const byHand = outcome !== 'sent' && !(setup.mailer.configured && companiesSignUp(process.env));
  const link = () => inviteUrl(setup.webOrigin, item.secret, from.company?.slug);
  const unsure = isUnsure(result) ? ({ unsure: true } as const) : {};
  return { mail: outcome, ...unsure, ...(byHand ? { link: link() } : {}) };
}

/** Makes the account, then mails one link: each within its own time. */
export async function sendInvite(deps: InviteDeps, from: Sender, item: ToSend): Promise<Sent> {
  await requireOpenCompany(deps.db, from.organisationId);
  const { accounts, accountTimeoutMs: ms } = deps.setup;
  const wanted = { person: personFor(from, item), inviteId: item.inviteId, ms };
  const hasAccount = await ensureForMail({ accounts, log: deps.log }, wanted);
  const known = { ...item, hasAccount };
  return toSent(deps, from, item, await mailWithin(deps, from, known, deps.setup.sendTimeoutMs));
}

const AT_ONCE = 5;
// The server said no to this address or this message. Anything else is about the connection,
// and the next mail would meet the same.
const ABOUT_THE_MAIL = /^(EENVELOPE|EMESSAGE)\b/;
const stopsTheRest = (result: MailResult): boolean =>
  result.outcome === 'failed' && result !== GONE && !ABOUT_THE_MAIL.test(result.reason);

// Not tried: the time was up, or the mail server could not be reached for an earlier one.
async function skip(deps: InviteDeps, item: ToSend): Promise<MailResult> {
  const { inviteId, secret } = item;
  await recordInviteMail(deps.db, { inviteId, tokenHash: secret.hash }, 'failed');
  return { outcome: 'failed', reason: 'SKIPPED' };
}

/**
 * The accounts of one request, then its mails: a few at a time, all within one deadline that
 * starts once the accounts are done. An address not mailed by then, or after the mail server
 * could not be reached, is answered as failed with its link.
 */
export async function sendInvites(
  deps: InviteDeps,
  from: Sender,
  items: readonly ToSend[],
): Promise<Map<string, Sent>> {
  const sent = new Map<string, Sent>();
  const ready = await ensureAccounts(deps, from, items);
  const deadline = Date.now() + deps.setup.batchTimeoutMs;
  const queue = items.map((item) => ({ ...item, hasAccount: ready.has(item.personId) }));
  let stopped = false;
  const work = async (): Promise<void> => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      const left = Math.min(deadline - Date.now(), deps.setup.sendTimeoutMs);
      const result =
        stopped || left <= 0 ? await skip(deps, item) : await mailWithin(deps, from, item, left);
      stopped ||= stopsTheRest(result);
      sent.set(item.email, toSent(deps, from, item, result));
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  if (stopped || Date.now() >= deadline) {
    deps.log({ level: 'warn', msg: 'invite mails cut short', mails: items.length });
  }
  return sent;
}
