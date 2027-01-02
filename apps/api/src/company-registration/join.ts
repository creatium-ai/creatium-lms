import { randomUUID } from 'node:crypto';
import {
  INVITE_LIMITS,
  REGISTRATION_LIMITS,
  isPublicMail,
  type CheckJoinBody,
  type CheckJoinResponse,
  type JoinCompanyBody,
} from '@open-lms/contracts';
import {
  checkJoinRequest,
  domainOf,
  joinableCompany,
  needsLongCode,
  saveJoinRequest,
  type Database,
} from '@open-lms/db';
import { invalidCode } from '../company-sign-up/accounts.js';
import { codeHash, matchesCode, newCode, newLongCode } from '../company-sign-up/code.js';
import { MINUTE_MS } from '../company-sign-up/limits.js';
import { type Log } from '../http/request-context.js';
import { companyLookOf } from '../invites/company-look.js';
import { newLinkSecret } from '../invites/link.js';
import { joinCodeMessage } from '../mail/join-code.js';
import { canTakePeople, type Registering } from './setup.js';

const DAY_MS = 24 * 60 * MINUTE_MS;

interface Asked {
  clientAddress: string;
  log: Log;
  body: JoinCompanyBody;
}

/** Only an address that may join gets a mail. Nobody else hears anything, here or on the page. */
async function deliver(
  db: Database,
  { setup, limits }: Registering,
  { company, email }: JoinCompanyBody,
  id: string,
): Promise<void> {
  // The list is checked when it is saved too, but a domain may have been saved before it was known.
  const isWork = !isPublicMail(domainOf(email));
  const found = isWork ? await joinableCompany(db, { slug: company }, email) : undefined;
  if (!found || !canTakePeople(setup)) {
    return;
  }
  const code = (await needsLongCode(db, email)) ? newLongCode() : newCode();
  await saveJoinRequest(db, {
    id,
    email,
    organisationId: found.organisationId,
    codeHash: await codeHash(id, code),
    lifetimeMs: limits.minutes * MINUTE_MS,
  });
  const look = await companyLookOf(db, company, setup.webOrigin);
  const message = joinCodeMessage({
    ...{ email, code, company: found.name, minutes: limits.minutes },
    color: look?.color,
  });
  if ((await setup.mailer.send(message)).outcome !== 'sent') {
    throw new Error('Mail not sent');
  }
}

/**
 * Answers before it looks, so neither the answer nor the time it takes tells an outsider whether
 * the company, its domain or the person is here.
 */
export function askToJoin(
  db: Database,
  registering: Registering,
  { clientAddress, log, body }: Asked,
): { id: string } {
  registering.limits.mail(clientAddress, body.email, log);
  const id = randomUUID();
  void deliver(db, registering, body, id).catch(() => {
    log({ level: 'warn', msg: 'The mail with a code to join a company could not be sent.' });
  });
  return { id };
}

/** A wrong code, one that ran out and one that was never sent are all the same answer. */
export async function checkJoin(
  db: Database,
  { limits }: Registering,
  { id, code }: CheckJoinBody,
  log: Log,
): Promise<CheckJoinResponse> {
  const digest = await codeHash(id, code);
  const secret = newLinkSecret();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + INVITE_LIMITS.expiryDays * DAY_MS);
  const joined = await checkJoinRequest(
    db,
    {
      id,
      maxTries: limits.maxTries,
      waitMs: REGISTRATION_LIMITS.waitingDays * DAY_MS,
      link: { tokenHash: secret.hash, now, expiresAt, minGapMs: 0 },
    },
    (hash) => matchesCode(hash, digest),
  );
  if (!joined) {
    throw invalidCode();
  }
  const { organisationId } = joined;
  if (joined.kind === 'waiting') {
    log({ level: 'info', msg: 'waiting to join', organisationId });
    return { waiting: true };
  }
  log({ level: 'info', msg: 'joined with a work address', personId: joined.personId });
  return { token: secret.value };
}
