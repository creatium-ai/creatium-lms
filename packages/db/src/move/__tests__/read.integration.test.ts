import { getTableName, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  seedUnit,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { seedVideo } from '../../__tests__/video-seeds.js';
import { LEFT_TABLES } from '../left-tables.js';
import { readMovedPage } from '../read.js';
import { MOVED_TABLES } from '../tables.js';
import { columnsOf, copyOf, everyTable, seedCompany, type Copy } from './copy.js';

let t: OpenTestDb;
let oak: string;
let pine: string;
let oakCopy: Copy;
let pineCopy: Copy;

beforeAll(async () => {
  t = await openTestDb();
  oak = await seedCompany(t.db);
  pine = await seedCompany(t.db);
  oakCopy = await copyOf(t.db, oak);
  pineCopy = await copyOf(t.db, pine);
});
afterAll(() => t.close());

const UUID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g;
const idsIn = (copy: Copy) => new Set(JSON.stringify(copy).match(UUID));

async function valuesOf(table: string, column: string): Promise<string[]> {
  const { rows } = await t.db.execute<{ value: string }>(sql`
    select ${sql.identifier(column)}::text as value from ${sql.identifier(table)}
    where ${sql.identifier(column)} is not null`);
  return rows.map(({ value }) => value);
}

describe('the list of what moves', () => {
  it('says of every table whether it moves, stays or is made again, once', async () => {
    const listed = [...MOVED_TABLES, ...LEFT_TABLES].map(({ table }) => getTableName(table));
    // A new table: add it to one of the files beside tables.ts, or to left-tables.ts.
    expect(listed.sort()).toEqual(await everyTable(t.db));
  });

  it('leaves reminder settings and queued emails on the original server', () => {
    expect(oakCopy).not.toHaveProperty('due_reminder_settings');
    expect(oakCopy).not.toHaveProperty('mail_queue');
  });

  it('says of every column of a table that moves whether it is read, once', async () => {
    for (const { table, moves, leaves = [] } of MOVED_TABLES) {
      const name = getTableName(table);
      // A new column: add it to `moves`, or to `leaves` when it must never leave this server.
      expect([...moves, ...leaves].sort(), name).toEqual((await columnsOf(t.db, name)).sort());
    }
  });
});

describe('reading one company', () => {
  it('has at least one row of every table that moves', () => {
    const empty = Object.keys(oakCopy).filter((table) => oakCopy[table].length === 0);
    expect(empty).toEqual([]);
  });

  it('reads nothing of the company next to it', () => {
    const theirs = idsIn(pineCopy);
    expect(theirs.size).toBeGreaterThan(50);
    expect([...idsIn(oakCopy)].filter((id) => theirs.has(id))).toEqual([]);
  });

  it('reads no key, token, code or sign-in id, wherever one is kept', async () => {
    const copied = new Set(
      Object.values(oakCopy).flatMap((rows) => rows.flatMap((row) => Object.values(row))),
    );
    let looked = 0;
    for (const table of await everyTable(t.db)) {
      const secret = (await columnsOf(t.db, table)).filter((name) =>
        /^token$|hash$|^sealed_|^grant(_id)?$|^external_id$|_subject$|^client_secret|upload_id$/.test(
          name,
        ),
      );
      for (const column of secret) {
        const values = (await valuesOf(table, column)).filter((value) => value.length > 1);
        looked += values.length;
        expect(
          values.filter((value) => copied.has(value)),
          `${table}.${column}`,
        ).toEqual([]);
      }
    }
    expect(looked).toBeGreaterThan(20);
  });
});

describe('what is copied', () => {
  it('moves the memory settings and practice scores without the notes', () => {
    expect(oakCopy.users[0]).toHaveProperty('coach_memory_off');
    expect(oakCopy.ai_coaches[0]).toHaveProperty('remembers');
    expect(oakCopy.launch_results[0]).toHaveProperty('score');
    expect(oakCopy.launch_results[0]).not.toHaveProperty('coach_note');
  });

  it('reads what a course saved, and leaves what it was launched with', async () => {
    const stored = await valuesOf('xapi_documents', 'document_id');
    expect(stored).toContain('LMS.LaunchData');
    expect(oakCopy.xapi_documents.map((row) => row.document_id)).toEqual(['bookmark']);
  });

  it('reads every column that moves, also one with the name of something in the query', () => {
    for (const { table, moves } of MOVED_TABLES) {
      const name = getTableName(table);
      expect(Object.keys(oakCopy[name][0]).sort(), name).toEqual([...moves].sort());
    }
    expect(oakCopy.session_dates[0].place).toEqual(expect.any(String));
  });

  it('does not read a video that is still being uploaded', async () => {
    const org = await seedOrganisation(t.db);
    await seedVideo(t.db, org, await seedCourse(t.db, org));
    expect((await readMovedPage(t.db, org, 'videos')).rows).toEqual([]);
  });

  it('reads dates the same way whatever style the database writes them in', async () => {
    await t.db.execute(sql`set datestyle = 'German, DMY'`);
    const copy = await copyOf(t.db, oak).finally(() => t.db.execute(sql`reset datestyle`));
    expect(copy).toEqual(oakCopy);
  });

  it('refuses a table that does not move, and a place that is none', async () => {
    await expect(readMovedPage(t.db, oak, 'scim_tokens')).rejects.toThrow('not a table that moves');
    await expect(readMovedPage(t.db, oak, 'users', ['a', 'b'])).rejects.toThrow('not a place');
  });
});

describe('reading page by page', () => {
  it('gives every person once, and says when it was the last page', async () => {
    const org = await seedOrganisation(t.db);
    const ids = [];
    for (let i = 0; i < 501; i += 1) {
      ids.push(await seedPerson(t.db, org));
    }
    const first = await readMovedPage(t.db, org, 'users');
    const second = await readMovedPage(t.db, org, 'users', first.next);
    expect([first.rows.length, second.rows.length, second.next]).toEqual([500, 1, null]);
    expect([...first.rows, ...second.rows].map(({ id }) => id).sort()).toEqual(ids.sort());
  });

  it('gives a unit after the one it is in, whatever their ids are', async () => {
    const org = await seedOrganisation(t.db);
    const id = (first: string) => `${first}0000000-0000-4000-8000-000000000000`;
    const top = await seedUnit(t.db, org, { id: id('f') });
    const middle = await seedUnit(t.db, org, { id: id('a'), parentId: top });
    const inside = await seedUnit(t.db, org, { id: id('0'), parentId: middle });
    const { rows } = await readMovedPage(t.db, org, 'org_units');
    expect(rows.map((row) => row.id)).toEqual([top, middle, inside]);
  });
});
