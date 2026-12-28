import { parseArgs } from 'node:util';
import { databaseUrl, type Operator } from '../operator.js';
import { reasonOf } from '../sample-data/reason.js';
import { openWithoutOldLms } from '../move/open-alone.js';
import { type Database } from '../sign-in.js';
import { listCompanies, setCompanyClosed } from './changes.js';
import { parseAccounts, runAccounts, type AccountCommand } from './accounts.js';
import {
  IMPORT_CODE_ACK,
  parseImportCodes,
  runImportCodes,
  type ImportCodeCommand,
} from './import-codes.js';
import { parseServices, runServices, type ServiceCommand } from './services.js';

export interface CompanyCli extends Operator {
  /** What the operator types after reading the warning. It has to be the word. */
  confirm: (word: string, warning: string) => Promise<string | undefined>;
  readInput: () => Promise<string>;
}

interface CloseCommand {
  name: 'close' | 'open' | 'move-open';
  slug: string;
  yes: boolean;
}
type Command = { addressFrom?: string } & (
  { name: 'list' } | CloseCommand | ServiceCommand | AccountCommand | ImportCodeCommand
);
const ORGANISATION_ID = 'organisation-id';

const validAddress = (slug: string) =>
  slug.length >= 3 && slug.length <= 40 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug);

function parseClose(args: readonly string[], yes: boolean): CloseCommand | undefined {
  const [name, slug] = args;
  if (args.length !== 2 || !validAddress(slug)) {
    return undefined;
  }
  const known = name === 'close' || name === 'move-open' || (name === 'open' && !yes);
  return known ? { name, slug, yes } : undefined;
}

function parseCommand(args: readonly string[]): Command | undefined {
  try {
    const { values, positionals } = parseArgs({
      args: [...args],
      allowPositionals: true,
      options: {
        'address-from': { type: 'string' },
        [ORGANISATION_ID]: { type: 'string' },
        yes: { type: 'boolean', default: false },
      },
    });
    const { 'address-from': addressFrom, [ORGANISATION_ID]: organisationId, yes } = values;
    if (organisationId !== undefined) {
      const command = yes ? undefined : parseImportCodes(positionals, organisationId);
      return command && { ...command, addressFrom };
    }
    if (positionals.join() === 'list' && !yes) {
      return { name: 'list', addressFrom };
    }
    const others = () =>
      parseServices(positionals) ??
      parseAccounts(positionals) ??
      (positionals[1] && validAddress(positionals[1]) ? parseImportCodes(positionals) : undefined);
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

async function openMoved(db: Database, { slug }: CloseCommand, { out }: Operator): Promise<number> {
  if (!(await openWithoutOldLms(db, slug))) {
    out(`No move of ${slug} is waiting for its old LMS. Nothing was changed.`);
    return 1;
  }
  out(`${slug} opens here in a few seconds, as long as the API runs.`);
  return 0;
}

/** What the operator has to know first. Opening again needs no question. */
const warningOf = ({ name, slug }: CloseCommand): string | undefined =>
  ({
    close: `Everyone at ${slug} will lose access.`,
    'move-open': `This opens ${slug} without a yes from its old LMS. If the old LMS still runs, close ${slug} there first. Otherwise people work in both.`,
    open: undefined,
  })[name];

function run(db: Database, command: Command, operator: CompanyCli): Promise<number> {
  switch (command.name) {
    case 'list':
      return list(db, operator);
    case 'close':
    case 'open':
      return setClosed(db, command, operator);
    case 'move-open':
      return openMoved(db, command, operator);
    case 'accounts-keep':
    case 'account':
    case 'account-release':
      return runAccounts(db, command, operator);
    case 'import-codes':
    case IMPORT_CODE_ACK:
      return runImportCodes(db, command, operator);
    default:
      return runServices(db, command, operator);
  }
}

async function isConfirmed(command: Command, { confirm }: CompanyCli): Promise<boolean> {
  if (command.name === IMPORT_CODE_ACK) {
    const company = 'slug' in command ? command.slug : `organization ${command.organisationId}`;
    const warning = `Acknowledge the pending record at ${company} only after manual reconciliation.`;
    return (await confirm(command.personId, warning)) === command.personId;
  }
  if (!('yes' in command) || command.yes) {
    return true;
  }
  const warning = warningOf(command);
  return !warning || (await confirm(command.slug, warning)) === command.slug;
}

export async function runCompanies(args: readonly string[], deps: CompanyCli): Promise<number> {
  const command = parseCommand(args);
  if (!command) {
    deps.out(
      'Usage: list | close ADDRESS [--yes] | open ADDRESS | move-open ADDRESS [--yes] | services [ALIAS...] | sign-in ADDRESS ALIAS | sign-in-remove ALIAS | accounts-keep < LIST | account ID | account-release ID',
    );
    deps.out('import-codes ADDRESS | import-code-ack ADDRESS PERSON_ID');
    deps.out(
      'import-codes --organisation-id UUID | import-code-ack PERSON_ID --organisation-id UUID',
    );
    deps.out(
      'Lists import sign-in setup pending at least 10 minutes. Setup may have been interrupted, unconfirmed, or already completed. Acknowledge an ID only after manual reconciliation.',
    );
    return 2;
  }
  try {
    const url = databaseUrl(command.addressFrom, deps);
    if (!url) {
      deps.out('DATABASE_URL is not set.');
      return 1;
    }
    if (!(await isConfirmed(command, deps))) {
      deps.out(
        command.name === IMPORT_CODE_ACK
          ? 'The person ID did not match. Nothing was changed.'
          : 'The address did not match. Nothing was changed.',
      );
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
