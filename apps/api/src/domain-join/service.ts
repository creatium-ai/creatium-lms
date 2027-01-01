import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { JOIN_CODE_DIGITS, type ConfirmDomainJoinBody } from '@open-lms/contracts';
import { confirmDomainJoin, saveDomainJoin, type Database } from '@open-lms/db';
import { invalidCode } from '../company-sign-up/accounts.js';
import { codeHash, matchesCode, newCode } from '../company-sign-up/code.js';
import { MINUTE_MS } from '../company-sign-up/limits.js';
import { nameFrom } from '../company-sign-up/name.js';
import { ApiError } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { type IssueSignInPass } from '../invites/accounts.js';
import { signInServerDown } from '../invites/refusals.js';
import { domainJoinMessage } from '../mail/company-sign-up.js';
import { inJoinTurn } from '../my-lms/shared-accounts.js';
import { workAddress } from './domains.js';
import { type DomainJoin } from './setup.js';

interface Sender {
  params: { slug: string };
  body: { email: string };
  clientAddress: string;
  log: Log;
}

type Pending = Pick<Parameters<typeof saveDomainJoin>[1], 'id' | 'email' | 'slug'>;

async function deliver(db: Database, setup: DomainJoin, pending: Pending, code: string) {
  if (!(await setup.available())) {
    return;
  }
  const { minutes } = setup.limits;
  const name = await saveDomainJoin(db, {
    ...pending,
    codeHash: await codeHash(pending.id, code),
    lifetimeMs: minutes * MINUTE_MS,
  });
  if (name !== undefined) {
    const message = domainJoinMessage({ email: pending.email, code, name, minutes });
    if ((await setup.mailer.send(message)).outcome !== 'sent') {
      throw new Error('Mail not sent');
    }
  }
}

// Rate limits, response and timing are independent of the list and of who already has an account.
export function askToJoin(db: Database, setup: DomainJoin, request: Sender) {
  const {
    body,
    params: { slug },
    clientAddress,
    log,
  } = request;
  const email = workAddress(body.email);
  if (!email) {
    throw new ApiError('validation_failed', 'Enter your work email.', [
      { path: 'body.email', message: 'Enter your work email.' },
    ]);
  }
  setup.limits.mail(slug, clientAddress, email, log);
  const id = randomUUID();
  void deliver(db, setup, { slug, email, id }, newCode(JOIN_CODE_DIGITS)).catch(() => {
    log({ level: 'warn', msg: 'The work email code could not be sent.' });
  });
  return { id };
}

type Newcomer = Parameters<Parameters<typeof confirmDomainJoin>[2]['provision']>[0];

/** What they sign in with. Undefined when the account with this address is somebody's already. */
async function openAccount({ rule, byCode }: DomainJoin, person: Newcomer) {
  try {
    await rule.mayBeSkipped();
    const reply = await byCode.open({
      ...person,
      secondStep: false,
      mailboxProven: true,
      name: nameFrom(person.email, 'learner').account,
    });
    return reply.ok ? { issue: reply.issueSignInPass } : undefined;
  } catch {
    throw signInServerDown();
  }
}

function passFrom(issue?: IssueSignInPass) {
  try {
    return issue?.();
  } catch {
    // The account was committed. Regular sign-in still works.
    return undefined;
  }
}

/** Longer than a wrong code takes, so the time does not say whether a code was ever sent. */
const REFUSED_AFTER_MS = 500;

export async function finishJoin(
  db: Database,
  setup: DomainJoin,
  slug: string,
  { id, code }: ConfirmDomainJoinBody,
) {
  const refused = sleep(REFUSED_AFTER_MS);
  const digest = await codeHash(id, code);
  let account: Awaited<ReturnType<typeof openAccount>>;
  const result = await inJoinTurn(() =>
    confirmDomainJoin(
      db,
      { id, slug, maxTries: setup.limits.maxTries },
      {
        verify: (hash) => matchesCode(hash, digest),
        displayName: (email) => nameFrom(email, 'learner').displayName,
        provision: async (person) => {
          account = await openAccount(setup, person);
          return account !== undefined;
        },
      },
    ),
  );
  if (!result) {
    await refused;
    throw invalidCode();
  }
  const signInPass = result.outcome === 'created' ? passFrom(account?.issue) : undefined;
  return { ...result, ...(signInPass ? { signInPass } : {}) };
}
