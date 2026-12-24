import { type Database } from '../sign-in.js';
import { organisationOfService, trustedServices } from '../sign-in-services.js';
import { keepAccountsOf, releaseAccount, vouchedFor } from '../vouched-accounts.js';
import { type CompanyCli } from './cli.js';

/**
 * Accounts are named by their id on the sign-in server. `accounts-keep` reads them from its input,
 * as `scripts/sign-in-services.mjs --accounts` writes them.
 */
export type AccountCommand =
  { name: 'accounts-keep' } | { name: 'account' | 'account-release'; account: string };

export function parseAccounts([name, ...rest]: readonly string[]): AccountCommand | undefined {
  if (name === 'accounts-keep' && rest.length === 0) {
    return { name };
  }
  const [account] = rest;
  return (name === 'account' || name === 'account-release') && rest.length === 1 && account
    ? { name, account }
    : undefined;
}

const LAST_LINE = 'end';

/** The accounts of each service. Undefined unless the list was written to its end. */
function readAccounts(input: string): Map<string, Set<string>> | undefined {
  const lines = input.split(/\r?\n/).filter((line) => line !== '');
  if (lines.pop() !== LAST_LINE) {
    return undefined;
  }
  const accounts = new Map<string, Set<string>>();
  for (const line of lines) {
    const [alias, account] = line.split('\t');
    const known = accounts.get(alias) ?? new Set<string>();
    accounts.set(alias, account ? known.add(account) : known);
  }
  return accounts;
}

async function keep(db: Database, { env, out, readInput }: CompanyCli): Promise<number> {
  const accounts = readAccounts(await readInput());
  if (!accounts) {
    out('The list of accounts did not arrive whole. Nothing was changed.');
    return 1;
  }
  let code = 0;
  for (const [alias, subjects] of accounts) {
    const organisationId = await organisationOfService(db, alias);
    if (organisationId) {
      await keepAccountsOf(db, { alias, organisationId }, [...subjects]);
      out(`${alias}\t${subjects.size} accounts kept`);
    } else if (!trustedServices(env).includes(alias)) {
      out(`WARNING: ${alias} has no company, so its accounts were not kept. Use sign-in first.`);
      code = 1;
    }
  }
  return code;
}

async function show(db: Database, account: string, { out }: CompanyCli): Promise<boolean> {
  const found = await vouchedFor(db, account);
  if (found.length === 0) {
    out('No company signed this account in.');
    return false;
  }
  out('Sign-in service\tCompany address\tKept since (UTC)');
  for (const { alias, slug, since } of found) {
    out(`${alias}\t${slug ?? '-'}\t${since.toISOString()}`);
  }
  return true;
}

const RELEASE =
  'This account will open every LMS it is in. First make sure that only the person can sign it in.';

async function release(db: Database, account: string, cli: CompanyCli): Promise<number> {
  if (!(await show(db, account, cli))) {
    return 1;
  }
  if ((await cli.confirm(account, RELEASE)) !== account) {
    cli.out('The account did not match. Nothing was changed.');
    return 1;
  }
  await releaseAccount(db, account);
  cli.out('Released. While it is still linked to a service, the next sign-in keeps it again.');
  return 0;
}

export async function runAccounts(
  db: Database,
  command: AccountCommand,
  cli: CompanyCli,
): Promise<number> {
  if (command.name === 'accounts-keep') {
    return keep(db, cli);
  }
  if (command.name === 'account-release') {
    return release(db, command.account, cli);
  }
  await show(db, command.account, cli);
  return 0;
}
