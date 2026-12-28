import { afterAll, beforeAll, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import { packageLeftovers } from '../../../schema.js';
import {
  expectFiles,
  FilesGoneError,
  isStillExpected,
  renewExpectedFiles,
  withExpectedFiles,
} from '../new-files.js';

let t: OpenTestDb;
let org: string;
beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

const FILES = () => `scorm/${org}/${crypto.randomUUID()}/`;
const isNoted = (files: string) => isStillExpected(t.db, org, files);

it('takes the note off together with what is written for the files', async () => {
  const files = FILES();
  await expectFiles(t.db, org, [files]);
  expect(await isNoted(files)).toBe(true);

  expect(await withExpectedFiles(t.db, org, [files], () => Promise.resolve('added'))).toBe('added');

  expect(await isNoted(files)).toBe(false);
});

it('keeps the note when writing fails', async () => {
  const files = FILES();
  await expectFiles(t.db, org, [files]);

  const add = () => Promise.reject(new Error('refused'));
  await expect(withExpectedFiles(t.db, org, [files], add)).rejects.toThrow('refused');

  expect(await isNoted(files)).toBe(true);
});

it('writes nothing once the sweep may have come for the files', async () => {
  const files = FILES();
  await expectFiles(t.db, org, [files]);
  await t.db
    .update(packageLeftovers)
    .set({ removedAt: sql`now()` })
    .where(eq(packageLeftovers.storagePrefix, files));
  let written = false;

  expect(await renewExpectedFiles(t.db, org, files)).toBe(false);
  const add = () => Promise.resolve((written = true));
  await expect(withExpectedFiles(t.db, org, [files], add)).rejects.toThrow(FilesGoneError);

  expect(written).toBe(false);
  expect(await isNoted(files)).toBe(true);
});

it('says nothing of the files of another company', async () => {
  const files = FILES();
  await expectFiles(t.db, org, [files]);
  const other = await seedOrganisation(t.db);
  expect(await isStillExpected(t.db, other, files)).toBe(false);
  expect(await renewExpectedFiles(t.db, other, files)).toBe(false);
});
