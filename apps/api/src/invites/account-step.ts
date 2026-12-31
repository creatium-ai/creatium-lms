import { requireOpenCompany } from '@open-lms/db';
import { type Log } from '../http/request-context.js';
import { type InvitedPerson, type SignInAccounts } from './accounts.js';
import { accountNameOf } from './name.js';
import { withDeadline } from '../mail/deadline.js';
import { type InviteDeps, type Sender, type ToSend } from './send.js';

const AT_ONCE = 5;

/** `DEADLINE`: not done in its time. `SKIPPED`: not tried, the time for the list was up. */
type Why = 'ERROR' | 'DEADLINE' | 'SKIPPED';

export interface AccountStep {
  accounts: SignInAccounts;
  log: Log;
}

/** The sign-in account of one invited person, waited for at most `ms`. */
export interface AccountWanted {
  person: InvitedPerson;
  inviteId: string;
  ms: number;
}

/**
 * Asks for the account and says whether it was made in its time. One that could not be made, or
 * not in time, is logged by ids and a fixed word, and stops nothing: the invite goes out and its
 * link works. This time is the account's own. None of it comes out of the time a mail may take.
 */
export const ensureAccountWithin = async (
  step: AccountStep,
  wanted: AccountWanted,
): Promise<boolean> => isThere(await ensured(step, wanted));

type Outcome = Why | 'NEW' | 'FOUND';
const isThere = (outcome: Outcome): boolean => outcome === 'NEW' || outcome === 'FOUND';

async function ensured({ accounts, log }: AccountStep, wanted: AccountWanted): Promise<Outcome> {
  const { person, inviteId, ms } = wanted;
  const outcome = ms <= 0 ? 'SKIPPED' : await made(accounts, person, ms);
  if (!isThere(outcome)) {
    const { personId } = person;
    log({ level: 'warn', msg: 'invite account failed', personId, inviteId, reason: outcome });
  }
  return outcome;
}

/**
 * Asks for the account, and says whether the person can sign in with it already: their mail then
 * tells them of no account to make. Only the mail to that person may show it, never an answer to
 * whoever invited. False when it is not known in time.
 */
export async function ensureForMail(step: AccountStep, wanted: AccountWanted): Promise<boolean> {
  const until = Date.now() + wanted.ms;
  const { firstPassword } = step.accounts;
  if ((await ensured(step, wanted)) !== 'FOUND' || !firstPassword) {
    return false;
  }
  const ready = firstPassword.stateOf(wanted.person).then(
    (state) => state === 'ready',
    () => false,
  );
  return withDeadline(ready, until - Date.now(), () => false);
}

// Still under way after its time, it is left to finish: whatever it ends in is not waited for.
function made(accounts: SignInAccounts, person: InvitedPerson, ms: number) {
  const asked = Promise.resolve()
    .then(() => accounts.ensureFor(person))
    .then(
      // What it answers is for a new account alone.
      (created): Outcome => (created ? 'NEW' : 'FOUND'),
      (): Outcome => 'ERROR',
    );
  return withDeadline<Outcome>(asked, ms, () => 'DEADLINE');
}

/**
 * The accounts of one request: a few at a time, all within one deadline of their own, before any
 * mail is sent. A sign-in server that is slow or gone costs this long at most, once, and no mail.
 * Answers with the ids of the people who can sign in already.
 */
export async function ensureAccounts(
  deps: InviteDeps,
  from: Sender,
  items: readonly ToSend[],
): Promise<ReadonlySet<string>> {
  const { accounts, accountTimeoutMs, accountBatchTimeoutMs } = deps.setup;
  const deadline = Date.now() + accountBatchTimeoutMs;
  const queue = [...items];
  const ready = new Set<string>();
  const work = async (): Promise<void> => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      await requireOpenCompany(deps.db, from.organisationId);
      const ms = Math.min(deadline - Date.now(), accountTimeoutMs);
      const wanted = { person: personFor(from, item), inviteId: item.inviteId, ms };
      if (await ensureForMail({ accounts, log: deps.log }, wanted)) {
        ready.add(item.personId);
      }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  return ready;
}

export const personFor = (from: Sender, item: ToSend): InvitedPerson => ({
  personId: item.personId,
  email: item.email,
  organisationId: from.organisationId,
  secondStep: item.secondStep,
  ...(item.displayName !== undefined && { knownAs: accountNameOf(item.displayName, item.email) }),
});
