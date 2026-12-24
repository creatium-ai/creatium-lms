import { parseArgs } from 'node:util';
import { databaseUrl, type Operator } from '../operator.js';
import { reasonOf } from '../sample-data/reason.js';
import { type Database } from '../sign-in.js';
import { listCompanies, setCompanyClosed } from './changes.js';

export interface CompanyCli extends Operator {
  confirm: (slug: string) => Promise<string | undefined>;
}

type Command = { addressFrom?: string } & (
  { name: 'list' } | { name: 'close' | 'open'; slug: string; yes: boolean }
);

const validAddress = (slug: string) =>
  slug.length >= 3 && slug.length <= 40 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug);

function parseCommand(args: readonly string[]): Command | undefined {
  try {
    const { values, positionals } = parseArgs({
      args: [...args],
      allowPositionals: true,
      options: { 'address-from': { type: 'string' }, yes: { type: 'boolean', default: false } },
    });
    const [name, slug] = positionals;
    const { 'address-from': addressFrom, yes } = values;
    if (name === 'list' && positionals.length === 1 && !yes) {
      return { name, addressFrom };
    }
    if (
      (name === 'close' || (name === 'open' && !yes)) &&
      positionals.length === 2 &&
      validAddress(slug)
    ) {
      return { name, slug, yes, addressFrom };
    }
  } catch {
    return undefined;
  }
}

async function run(db: Database, command: Command, out: Operator['out']): Promise<number> {
  if (command.name === 'list') {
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
          row.closedAt ? 'closed' : 'open',
        ].join('\t'),
      );
    }
    return 0;
  }
  const closed = command.name === 'close';
  const result = await setCompanyClosed(db, command.slug, closed);
  if (result === 'missing') {
    out('No company has that address.');
    return 1;
  }
  out(
    `${command.slug} is ${result === 'unchanged' ? 'already' : 'now'} ${closed ? 'closed' : 'open'}.`,
  );
  return 0;
}

export async function runCompanies(args: readonly string[], deps: CompanyCli): Promise<number> {
  const command = parseCommand(args);
  if (!command) {
    deps.out('Usage: list | close ADDRESS [--yes] | open ADDRESS');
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
      (await deps.confirm(command.slug)) !== command.slug
    ) {
      deps.out('The address did not match. Nothing was changed.');
      return 1;
    }
    const { db, close } = deps.connect(url);
    try {
      return await run(db, command, deps.out);
    } finally {
      await close().catch(() => undefined);
    }
  } catch (err) {
    deps.out(`Company command failed: ${reasonOf(err)}.`);
    return 1;
  }
}
