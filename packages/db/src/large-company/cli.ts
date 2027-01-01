import { type Logger } from 'drizzle-orm';
import { databaseUrl, type Operator } from '../operator.js';
import { ALLOW_SETTING } from '../sample-data/cli.js';
import { reasonOf, SampleDataError } from '../sample-data/reason.js';
import { type Database } from '../sign-in.js';
import { parseCommand, type Command } from './command.js';
import { fillLargeCompany } from './fill/fill.js';
import { measureRead, Statements, type Measured } from './measure/measure.js';
import { type Read } from './measure/read.js';
import { isOver, tableOf } from './measure/report.js';
import { findSubjects } from './measure/subjects.js';
import { type Company } from './size.js';

export interface LargeCompanyDeps extends Omit<Operator, 'connect'> {
  connect: (url: string, logger: Logger) => { db: Database; close: () => Promise<void> };
  writeFile: (path: string, text: string) => void;
  now: () => Date;
  companies: readonly Company[];
  reads: readonly Read[];
}

const OK = 0;
const FAILED = 1;
const USAGE = 2;

const USAGE_TEXT = [
  'Usage: fill                                          write the large company into an empty database',
  '       measure [--runs=N] [--only=TEXT] [--json=PATH]  time what the busiest screens read',
  '       --address-from=PATH with either: take DATABASE_URL, and nothing else, from that file',
].join('\n');

const REFUSED = `Nothing was written. Filling a database needs ${ALLOW_SETTING}=true in the environment.`;

async function fill(db: Database, deps: LargeCompanyDeps): Promise<number> {
  const today = new Date(deps.now());
  today.setUTCHours(0, 0, 0, 0);
  await fillLargeCompany(db, { companies: deps.companies, today, onDone: deps.out });
  return OK;
}

type Measure = Extract<Command, { name: 'measure' }>;

async function measure(
  db: Database,
  statements: Statements,
  { runs, only = '', json }: Measure,
  deps: LargeCompanyDeps,
): Promise<number> {
  const reads = deps.reads.filter(({ name }) => name.includes(only));
  if (reads.length === 0) {
    throw new SampleDataError('no read has that in its name');
  }
  const subjects = await findSubjects(db);
  const rows: Measured[] = [];
  for (const read of reads) {
    rows.push(await measureRead(read, { db, statements, subjects, runs }));
  }
  tableOf(rows).forEach(deps.out);
  if (json !== undefined) {
    deps.writeFile(json, `${JSON.stringify({ runs, reads: rows }, null, 2)}\n`);
  }
  return rows.some(isOver) ? FAILED : OK;
}

async function run(command: Command, url: string, deps: LargeCompanyDeps): Promise<number> {
  const statements = new Statements();
  const { db, close } = deps.connect(url, statements);
  try {
    return command.name === 'fill'
      ? await fill(db, deps)
      : await measure(db, statements, command, deps);
  } finally {
    // Committed or rolled back by now: a connection that will not close changes nothing.
    await close().catch(() => undefined);
  }
}

/** The `fill` and `measure` commands. Returns the exit status: 1 too when a read is over budget. */
export async function runCli(args: readonly string[], deps: LargeCompanyDeps): Promise<number> {
  const command = parseCommand(args);
  if (!command) {
    deps.out(USAGE_TEXT);
    return USAGE;
  }
  if (command.name === 'fill' && deps.env[ALLOW_SETTING] !== 'true') {
    deps.out(REFUSED);
    return FAILED;
  }
  const url = databaseUrl(command.addressFrom, deps);
  if (!url) {
    deps.out('DATABASE_URL is not set.');
    return FAILED;
  }
  try {
    return await run(command, url, deps);
  } catch (err) {
    deps.out(`The ${command.name} command stopped: ${reasonOf(err)}.`);
    return FAILED;
  }
}
