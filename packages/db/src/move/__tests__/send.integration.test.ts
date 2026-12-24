import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { tokenFor } from '../../__tests__/every-table-seeds.js';
import { openTestDb, type OpenTestDb } from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import { countMovedRows } from '../count.js';
import { readMovedFiles } from '../files.js';
import { readMovedPage } from '../read.js';
import { sendMovedFile, sendMovedFiles, sendMovedPage, sizeOfMove } from '../send.js';
import { movedTableNames } from '../tables.js';
import { seedCompany } from './copy.js';

const { companyMoves, organisations } = schema;
const KEY = { keyHash: tokenFor('the key').tokenHash, pauseHours: 12 };
const OTHER = { ...KEY, keyHash: tokenFor('another key').tokenHash };
const PEOPLE = { table: 'users', after: null };

let t: OpenTestDb;
let oak: string;
let pine: string;

/** The company as the operator, the admin or the new LMS left it. */
async function make(closedAt: Date | null, pausedAt: Date | null, canceledAt: Date | null = null) {
  await t.db.update(organisations).set({ closedAt }).where(eq(organisations.id, oak));
  const move = { keyHash: KEY.keyHash, connectedAt: new Date(), pausedAt, canceledAt };
  await t.db.update(companyMoves).set(move).where(eq(companyMoves.organisationId, oak));
}
const NOON = new Date();

beforeAll(async () => {
  t = await openTestDb();
  oak = await seedCompany(t.db);
  pine = await seedCompany(t.db);
});
afterAll(() => t.close());

describe('what a key opens', () => {
  it('is every row and file of its own company, and nothing of the one next to it', async () => {
    await make(NOON, NOON);
    for (const table of movedTableNames()) {
      const sent = await sendMovedPage(t.db, KEY, { table, after: null });
      expect(sent).toEqual(await readMovedPage(t.db, oak, table));
    }
    expect(await sendMovedFiles(t.db, KEY, null)).toEqual(await readMovedFiles(t.db, oak));
    const [theirs] = (await readMovedFiles(t.db, pine)).files;
    expect(await sendMovedFile(t.db, KEY, theirs)).toBeUndefined();
    const [mine] = (await readMovedFiles(t.db, oak)).files;
    expect(await sendMovedFile(t.db, KEY, mine)).toEqual(mine);
  });

  it('is nothing for a key nobody has, or once the move is canceled', async () => {
    await make(NOON, NOON);
    expect(await sendMovedPage(t.db, OTHER, PEOPLE)).toBe('unknown');
    expect(await sizeOfMove(t.db, OTHER)).toBeUndefined();
    await make(null, NOON, NOON);
    expect(await sendMovedPage(t.db, KEY, PEOPLE)).toBe('unknown');
    expect(await sendMovedFiles(t.db, KEY, null)).toBe('unknown');
    expect(await sizeOfMove(t.db, KEY)).toBeUndefined();
  });

  it('is only the size until the company is paused for this move', async () => {
    const later = new Date(NOON.getTime() + 1000);
    for (const [closed, paused] of [
      [null, null],
      [NOON, null],
      [null, NOON],
      [later, NOON],
    ]) {
      await make(closed, paused);
      expect(await sendMovedPage(t.db, KEY, PEOPLE)).toBe('not_paused');
      expect(await sendMovedFiles(t.db, KEY, null)).toBe('not_paused');
    }
    const size = await sizeOfMove(t.db, KEY);
    expect(size?.rows).toEqual(await countMovedRows(t.db, oak));
    const { files } = await readMovedFiles(t.db, oak);
    expect(size?.files).toBe(files.length);
    expect(size?.bytes).toBe(files.reduce((sum, file) => sum + file.size, 0));
  });
});
