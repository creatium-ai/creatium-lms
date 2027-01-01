import { count, sql } from 'drizzle-orm';
import { checkPeopleAdded } from '../../people/capacity.js';
import { SampleDataError } from '../../sample-data/reason.js';
import * as schema from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { type Company } from '../size.js';
import { AUDIT } from './audit.js';
import { COURSES } from './courses.js';
import { ENROLMENTS } from './enrolments.js';
import { GIVEN } from './given.js';
import { LEARNING } from './learning.js';
import { PEOPLE } from './people.js';
import { madeFor, type Section } from './section.js';
import { TREE } from './tree.js';
import { idOf, word } from './values.js';

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

/** Written in this order, each part after what it points at. */
const PARTS: readonly (readonly Section[])[] = [
  [...PEOPLE, ...TREE, ...COURSES],
  ENROLMENTS,
  GIVEN,
  LEARNING,
  AUDIT,
];

export interface FillRequest {
  companies: readonly Company[];
  today: Date;
  /** Told of each part as it is done. */
  onDone?: (line: string) => void;
}

// One that runs beside this waits for the lock, and then finds the companies.
async function refuseUnlessEmpty(tx: Transaction): Promise<void> {
  await tx.execute(sql`lock table organisations in share row exclusive mode`);
  const [{ held }] = await tx.select({ held: count() }).from(schema.organisations);
  if (held > 0) {
    throw new SampleDataError(
      'this database already holds a company, and the large one goes only into an empty database',
    );
  }
}

async function makeCompany(tx: Transaction, company: Company, createdAt: Date): Promise<string> {
  const [{ id }] = await tx
    .insert(schema.organisations)
    .values({ id: idOf(company, 'company', word('1')), name: company.name, createdAt })
    .returning({ id: schema.organisations.id });
  return id;
}

async function fillCompany(tx: Transaction, company: Company, request: FillRequest) {
  const organisationId = await makeCompany(tx, company, request.today);
  const made = madeFor(company, organisationId, request.today);
  for (const part of PARTS) {
    for (const { name, write } of part) {
      const began = performance.now();
      const { rowCount } = (await tx.execute(write(made))) as unknown as { rowCount: number };
      const seconds = ((performance.now() - began) / 1000).toFixed(1);
      request.onDone?.(`${company.name}: ${rowCount} ${name} in ${seconds} s`);
    }
    // The next part joins what this one wrote, and without figures Postgres takes it for empty.
    await tx.execute(sql`analyze`);
  }
  await checkPeopleAdded(tx, organisationId);
}

/** Writes the made-up companies into an empty database, all of them or nothing at all. */
export async function fillLargeCompany(db: Database, request: FillRequest): Promise<void> {
  await db.transaction(async (tx) => {
    await refuseUnlessEmpty(tx);
    for (const company of request.companies) {
      await fillCompany(tx, company, request);
    }
  });
  // As the server itself does in time: reads from an index then need not look at each row.
  await db.execute(sql`vacuum analyze`);
}
