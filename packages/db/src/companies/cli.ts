import { parseArgs } from 'node:util';
import { databaseUrl, type Operator } from '../operator.js';
import { reasonOf } from '../sample-data/reason.js';
import { type Database } from '../sign-in.js';
import { listCompanies, setCompanyClosed } from './changes.js';
import { parseAccounts, runAccounts, type AccountCommand } from './accounts.js';
import { parseServices, runServices, type ServiceCommand } from './services.js';

export interface CompanyCli extends Operator {
  /** What the operator types after reading the warning. It has to be the word. */
  confirm: (word: string, warning: string) => Promise<string | undefined>;
  readInput: () => Promise<string>;
}

interface CloseCommand {
  name: 'close' | 'open';
  slug: string;
  yes: boolean;
}
type Command = { addressFrom?: string } & (
  { name: 'list' } | CloseCommand | ServiceCommand | AccountCommand
);

const validAddress = (slug: string) =>
  slug.length >= 3 && slug.length <= 40 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug);

function parseClose(args: readonly string[], yes: boolean): CloseCommand | undefined {
  const [name, slug] = args;
  if (args.length !== 2 || !validAddress(slug)) {
    return undefined;
  }
  return name === 'close' || (name === 'open' && !yes) ? { name, slug, yes } : undefined;
}

function parseCommand(args: readonly string[]): Command | undefined {
  try {
    const { values, positionals } = parseArgs({
      args: [...args],
      allowPositionals: true,
      options: { 'address-from': { type: 'string' }, yes: { type: 'boolean', default: false } },
    });
    const { 'address-from': addressFrom, yes } = values;
    if (positionals.join() === 'list' && !yes) {
      return { name: 'list', addressFrom };
    }
    const others = () => parseServices(positionals) ?? parseAccounts(positionals);
    const command = parseClose(positionals, yes) ?? (yes ? undefined : others());
    return command && { ...command, addressFrom };
  } catch {
    return undefined;
  }
}

const statusOf = ({ closedAt, moved }: { closedAt: Date | null; moved: boolean }): string => {
  if (!closedAt) {
    return 'open';
  }
  return moved ? 'closed (moved to another LMS)' : 'closed';
};

async function list(db: Database, { out }: Operator): Promise<number> {
  out('Name\tAddress\tPeople\tStorage (bytes)\tCreated (UTC)\tStatus');
  for (const row of await listCompanies(db)) {
    const name = row.name.replace(/\p{Cc}/gu, ' ');
    out(
      [
        name,
        row.slug ?? '-',
        row.people,
        row.storage,
        row.createdAt.toISOString(),
        statusOf(row),
      ].join('\t'),
    );
  }
  return 0;
}

async function setClosed(db: Database, command: CloseCommand, { out }: Operator): Promise<number> {
  const closed = command.name === 'close';
  const result = await setCompanyClosed(db, command.slug, closed);
  if (result === 'missing') {
    out('No company has that address.');
    return 1;
  }
  out(
    `${command.slug} is ${result === 'unchanged' ? 'already' : 'now'} ${closed ? 'closed' : 'open'}.`,
  );
  if (result === 'had_moved') {
    out(
      'It had moved to another LMS. People may work there already, so tell them which one to use.',
    );
  }
  return 0;
}

function run(db: Database, command: Command, operator: CompanyCli): Promise<number> {
  switch (command.name) {
    case 'list':
      return list(db, operator);
    case 'close':
    case 'open':
      return setClosed(db, command, operator);
    case 'accounts-keep':
    case 'account':
    case 'account-release':
      return runAccounts(db, command, operator);
    default:
      return runServices(db, command, operator);
  }
}

export async function runCompanies(args: readonly string[], deps: CompanyCli): Promise<number> {
  const command = parseCommand(args);
  if (!command) {
    deps.out(
      'Usage: list | close ADDRESS [--yes] | open ADDRESS | services [ALIAS...] | sign-in ADDRESS ALIAS | sign-in-remove ALIAS | accounts-keep < LIST | account ID | account-release ID',
    );
    return 2;
  }
  try {
    const url = databaseUrl(command.addressFrom, deps);
    if (!url) {
      deps.out('DATABASE_URL is not set.');
      return 1;
    }
    if (
      command.name === 'close' &&
      !command.yes &&
      (await deps.confirm(command.slug, `Everyone at ${command.slug} will lose access.`)) !==
        command.slug
    ) {
      deps.out('The address did not match. Nothing was changed.');
      return 1;
    }
    const { db, close } = deps.connect(url);
    try {
      return await run(db, command, deps);
    } finally {
      await close().catch(() => undefined);
    }
  } catch (err) {
    deps.out(`Company command failed: ${reasonOf(err)}.`);
    return 1;
  }
}
