import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openTestDb, type OpenTestDb } from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import { PAGE_BYTES, readMovedPage, type MovedRow } from '../read.js';
import { seedCompany } from './copy.js';

const { xapiStatements } = schema;
const TABLE = 'xapi_statements';

let t: OpenTestDb;
let oak: string;
let registrationId: string;

beforeAll(async () => {
  t = await openTestDb();
  oak = await seedCompany(t.db);
  const [statement] = await t.db
    .select()
    .from(xapiStatements)
    .where(eq(xapiStatements.organisationId, oak));
  ({ registrationId } = statement);
});
afterAll(() => t.close());
beforeEach(() => t.db.delete(xapiStatements));

const idOf = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
async function save(n: number, text: string) {
  const row = { organisationId: oak, id: idOf(n), registrationId, storedAt: new Date() };
  await t.db.insert(xapiStatements).values({ ...row, statement: { text } });
}
const bytesOf = (rows: MovedRow[]) =>
  rows
    .flatMap((row) => Object.values(row))
    .reduce((sum, value) => sum + Buffer.byteLength(value ?? ''), 0);

async function readAll() {
  const pages: MovedRow[][] = [];
  let after: string[] | null = null;
  do {
    const page = await readMovedPage(t.db, oak, TABLE, after);
    pages.push(page.rows);
    after = page.next;
  } while (after);
  return pages;
}
const ids = (pages: MovedRow[][]) => pages.flat().map(({ id }) => id);
const upTo = (count: number) => Array.from({ length: count }, (_, n) => idOf(n));

describe('a page of large rows', () => {
  it.each([
    // Random text takes its full size on disk. The other shrinks to nearly nothing there, and
    // every one of its characters is written with a second one in front.
    ['that do not shrink on disk', () => randomBytes(450_000).toString('hex')],
    ['that shrink on disk', () => '"'.repeat(450_000)],
  ])('ends early for rows %s, and the next one goes on without a gap', async (_, text) => {
    for (let n = 0; n < 12; n += 1) {
      await save(n, text());
    }
    const pages = await readAll();
    expect(pages).toHaveLength(3);
    for (const rows of pages) {
      expect(bytesOf(rows)).toBeLessThanOrEqual(PAGE_BYTES);
    }
    expect(ids(pages)).toEqual(upTo(12));
  });

  it('has one row alone when that is larger than a page', async () => {
    await save(0, 'small');
    await save(1, randomBytes(PAGE_BYTES).toString('hex'));
    await save(2, 'small');
    const pages = await readAll();
    expect(pages.map((rows) => rows.length)).toEqual([1, 1, 1]);
    expect(bytesOf(pages[1])).toBeGreaterThan(PAGE_BYTES);
    expect(ids(pages)).toEqual(upTo(3));
  });

  it('has as many small rows as before, and none of an empty table', async () => {
    for (let n = 0; n < 501; n += 1) {
      await save(n, 'small');
    }
    const pages = await readAll();
    expect(pages.map((rows) => rows.length)).toEqual([500, 1]);
    expect(ids(pages)).toEqual(upTo(501));
    await t.db.delete(xapiStatements);
    expect(await readMovedPage(t.db, oak, TABLE)).toEqual({ rows: [], next: null });
  });
});
