import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ENDED, setEnd } from '../../../__tests__/access-end.js';
import { hideItem } from '../../../__tests__/course-item-seeds.js';
import { unnamed } from '../../../__tests__/course-seeds.js';
import { HANDED_IN_PDF } from '../../../__tests__/module-seeds.js';
import { expiresIn, giveCertificates, renew } from '../../../__tests__/renewal-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import { companyStorageBytes } from '../../../company-storage.js';
import * as schema from '../../../schema.js';
import { findCourseModules, saveCourseModules } from '../../index.js';
import { withFiles } from '../file-list.js';
import {
  findHandIn,
  handInWork,
  hasFilesNotHandedIn,
  keepHandInFile,
  myHandIns,
  type NewHandInFile,
  readHandInFile,
  readMyHandInFile,
  removeHandInFile,
} from '../index.js';
import { versionsInAllRounds } from '../rows.js';
import { ACCEPT, REVISE, seedAssignment } from './assignment-seeds.js';

const { courseItems, handInFiles, organisations, users } = schema;
const LIMITS = { files: 2, allFileBytes: 1000 };
const OTHER_TEAM = { units: ['0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a11'] };

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});

const setWays = (itemId: string, handInWays: string) =>
  t.db.update(courseItems).set({ handInWays }).where(eq(courseItems.id, itemId));

/** Someone at an assignment that takes files, in a company of its own. */
async function begun(others: string[] = []) {
  org = await seedOrganisation(t.db);
  const a = await seedAssignment(t.db, org, others);
  await setWays(a.items[0], 'text,link,file');
  const keep = (over: Partial<NewHandInFile> = {}) =>
    keepHandInFile(t.db, {
      ...a.mine,
      id: randomUUID(),
      name: 'Plan.pdf',
      contentType: 'application/pdf',
      bytes: HANDED_IN_PDF,
      limits: LIMITS,
      ...over,
    });
  /** Keeps a file, and answers with its id. */
  const kept = async (name?: string) => {
    const id = randomUUID();
    expect(await keep({ id, ...(name && { name }) })).toMatchObject({ status: 'saved' });
    return id;
  };
  const handInWith = (files: string[], id: string = randomUUID()) =>
    handInWork(t.db, { ...a.mine, id, format: 'text', body: 'My plan', files });
  const myFile = (id: string) => readMyHandInFile(t.db, { ...a.mine, id });
  const rows = () => t.db.select().from(handInFiles).where(eq(handInFiles.organisationId, org));
  return { ...a, keep, kept, handInWith, myFile, rows };
}

describe('a file for the next version', () => {
  it('waits with the learner, and then goes with the version', async () => {
    const a = await begun();
    const file = await a.kept();
    const shown = {
      ...{ id: file, name: 'Plan.pdf', contentType: 'application/pdf' },
      size: HANDED_IN_PDF.length,
    };
    expect(await a.read()).toMatchObject({ versions: [], files: [shown] });
    expect(await a.handInWith([file])).toMatchObject({
      status: 'handed_in_now',
      versions: [{ number: 1, files: [shown] }],
      files: [],
    });
  });

  it('is known to wait until it is handed in, for its person and course only', async () => {
    const a = await begun();
    const b = await seedAssignment(t.db, org);
    const waits = (who: Partial<typeof a> = {}) => hasFilesNotHandedIn(t.db, { ...a, ...who });
    expect(await waits()).toBe(false);
    const file = await a.kept();
    expect(await waits()).toBe(true);
    expect(await waits({ userId: b.userId })).toBe(false);
    expect(await waits({ courseId: b.courseId })).toBe(false);
    expect(await waits({ organisationId: randomUUID() })).toBe(false);
    await a.handInWith([file]);
    expect(await waits()).toBe(false);
  });

  it('is kept once when it is sent again', async () => {
    const a = await begun();
    const id = randomUUID();
    await a.keep({ id });
    expect(await a.keep({ id })).toMatchObject({ status: 'saved' });
    expect(await a.rows()).toHaveLength(1);
  });

  it('can be taken away until it is handed in', async () => {
    const a = await begun();
    const [first, second] = [await a.kept(), await a.kept('Notes.pdf')];
    const remove = (id: string) => removeHandInFile(t.db, { ...a.mine, id });
    expect(await remove(first)).toMatchObject({ status: 'saved', files: [{ id: second }] });
    await a.handInWith([second]);
    expect(await remove(second)).toMatchObject({ status: 'saved' });
    expect(await a.rows()).toMatchObject([{ id: second }]);
  });

  it('goes when other files are handed in without it', async () => {
    const a = await begun();
    const [left, sent] = [await a.kept(), await a.kept('Notes.pdf')];
    await a.handInWith([sent]);
    expect((await a.rows()).map(({ id }) => id)).toEqual([sent]);
    expect(await a.myFile(left)).toEqual({ status: 'not_found' });
  });

  it('stays with its own version when the work is handed in again', async () => {
    const a = await begun();
    const first = await a.kept('First.pdf');
    const version = randomUUID();
    await a.handInWith([first], version);
    await a.review(version, REVISE);
    const second = await a.kept('Second.pdf');
    await a.handInWith([second]);
    expect(await a.read()).toMatchObject({
      versions: [{ files: [{ name: 'Second.pdf' }] }, { files: [{ name: 'First.pdf' }] }],
    });
    expect(await a.myFile(first)).toMatchObject({ status: 'found' });
  });

  it('is refused where files are not asked for, and while work waits', async () => {
    const a = await begun();
    const file = await a.kept();
    await setWays(a.items[0], 'text,link');
    expect(await a.keep()).toEqual({ status: 'closed' });
    expect(await a.handInWith([file])).toEqual({ status: 'handed_in' });
    await setWays(a.items[0], 'text,file');
    await a.handInWith([file]);
    expect(await a.keep()).toEqual({ status: 'closed' });
  });

  it('has a limit for one version, for one person and for the company', async () => {
    const a = await begun();
    expect(await a.keep({ bytes: Buffer.alloc(1001) })).toEqual({ status: 'full' });
    await a.kept();
    expect(await a.keep({ bytes: Buffer.alloc(1000) })).toEqual({ status: 'full' });
    await a.kept();
    expect(await a.keep()).toEqual({ status: 'too_many' });
    const [{ bytes }] = await t.db
      .select({ bytes: companyStorageBytes })
      .from(organisations)
      .where(eq(organisations.id, org));
    expect(bytes).toBe(2 * HANDED_IN_PDF.length);
  });
});

describe('files and a renewal', () => {
  /** One file handed in, and one that waits at another assignment as the person begins again. */
  async function renewed() {
    const a = await begun(['Extra task']);
    const isExtra = eq(courseItems.id, a.items[1]);
    await t.db.update(courseItems).set({ optional: true }).where(isExtra);
    await setWays(a.items[1], 'text,file');
    await giveCertificates(t.db, a);
    const extra = { attemptId: await a.attemptOf(a.items[1]) };
    const [sent, left, version] = [await a.kept('Sent.pdf'), randomUUID(), randomUUID()];
    expect(await a.keep({ ...extra, id: left })).toMatchObject({ files: [{ id: left }] });
    await a.handInWith([sent], version);
    await a.review(version, ACCEPT);
    await expiresIn(t.db, a, 20);
    expect(await hasFilesNotHandedIn(t.db, a)).toBe(true);
    expect(await renew(t.db, a)).toMatchObject({ status: 'started' });
    expect(await hasFilesNotHandedIn(t.db, a)).toBe(false);
    return { a, sent, extra };
  }

  it('frees what was not handed in, and what was stays with its version', async () => {
    const { a, sent, extra } = await renewed();
    expect((await a.rows()).map(({ id }) => id)).toEqual([sent]);
    expect(await myHandIns(t.db, { ...a.mine, ...extra })).toMatchObject({ files: [] });

    const again = { attemptId: await a.attemptOf(a.items[0]) };
    const next = randomUUID();
    // All the room there is, but for the file that stayed.
    const limits = { files: 2, allFileBytes: 2 * HANDED_IN_PDF.length };
    expect(await a.keep({ ...again, id: next, limits })).toMatchObject({
      status: 'saved',
      files: [{ id: next }],
      versions: [{ earlierRound: true, files: [{ id: sent }] }],
    });
  });

  it('shows what waits at one attempt only there', async () => {
    const a = await begun(['Extra task']);
    const [sent, version] = [await a.kept('Sent.pdf'), randomUUID()];
    await a.handInWith([sent], version);
    await a.review(version, REVISE);
    const waits = await a.kept('Next.pdf');
    const versions = await versionsInAllRounds(t.db, a.mine);
    const other = { ...a.mine, attemptId: await a.attemptOf(a.items[1]) };
    for (const [owner, files] of [
      [a.mine, [{ id: waits }]],
      [other, []],
    ] as const) {
      expect(await withFiles(t.db, owner, versions)).toMatchObject({
        versions: [{ files: [{ id: sent }] }],
        files,
      });
    }
  });
});

describe('who can have a file', () => {
  it('is nobody else: not a colleague, and not under an id of theirs', async () => {
    const a = await begun();
    const b = await seedAssignment(t.db, org);
    await setWays(b.items[0], 'text,file');
    const file = await a.kept();
    expect(await readMyHandInFile(t.db, { ...b.mine, id: file })).toEqual({ status: 'not_found' });
    expect(await a.keep({ userId: b.userId })).toEqual({ status: 'not_found' });
    expect(await a.keep({ ...b.mine, id: file })).toEqual({ status: 'closed' });
    await removeHandInFile(t.db, { ...b.mine, id: file });
    const words = { format: 'text' as const, body: 'Mine', files: [file] };
    expect(await handInWork(t.db, { ...b.mine, ...words, id: randomUUID() })).toEqual({
      status: 'handed_in',
    });
    expect(await a.rows()).toHaveLength(1);
  });

  it('ends for the learner when the course does, and the file stays', async () => {
    const a = await begun();
    const file = await a.kept();
    await setEnd(t.db, a, ENDED);
    expect(await a.myFile(file)).toEqual({ status: 'access_ended' });
    expect(await a.keep()).toEqual({ status: 'access_ended' });
    expect(await a.rows()).toHaveLength(1);
  });

  it('is a trainer who may see that work now, once it is handed in', async () => {
    const a = await begun();
    const other = await seedOrganisation(t.db);
    const file = await a.kept();
    const version = await a.handedIn('First');
    await a.review(version, REVISE);
    const [draft, sent] = [await a.kept(), randomUUID()];
    const ask = (handInId: string, fileId: string, scope: typeof a.of.scope = a.of.scope) =>
      readHandInFile(t.db, { ...a.of, scope, handInId, fileId });
    expect(await ask(version, file)).toBeUndefined();
    expect(await ask(version, draft)).toBeUndefined();
    expect(await findHandIn(t.db, { ...a.of, handInId: version })).toMatchObject({
      versions: [{ files: [] }],
    });

    await a.handInWith([draft], sent);
    expect((await ask(sent, draft))?.bytes).toEqual(HANDED_IN_PDF);
    expect(await ask(version, draft)).toBeUndefined();
    expect(await ask(sent, draft, { organisationId: org, ...OTHER_TEAM })).toBeUndefined();
    expect(await ask(sent, draft, { organisationId: other, units: 'all' })).toBeUndefined();
    await hideItem(t.db, a.items[0]);
    expect(await ask(sent, draft)).toBeUndefined();
  });
});

it('goes when its person is deleted', async () => {
  const a = await begun();
  await a.handInWith([await a.kept()]);
  await t.db.delete(users).where(eq(users.id, a.userId));
  expect(await a.rows()).toEqual([]);
});

describe('the setting of an author', () => {
  const save = async (a: Awaited<ReturnType<typeof begun>>, more: { filesNotSaid?: true }) => {
    const found = await findCourseModules(t.db, org, a.courseId);
    const content = {
      kind: 'assignment' as const,
      contentUrl: null,
      completionRule: 'on_result' as const,
      instructions: 'Plan a longer talk.',
      handInWays: 'text,link',
      ...more,
    };
    const item = { id: a.items[0], title: 'Plan a talk', description: null, content };
    const saved = await saveCourseModules(t.db, unnamed(org), {
      courseId: a.courseId,
      revision: found?.revision ?? 0,
      wasPublished: true,
      modules: [{ id: a.module.id, title: 'First', items: [item] }],
    });
    expect(saved.status).toBe('saved');
    const where = eq(courseItems.id, a.items[0]);
    const [{ ways }] = await t.db
      .select({ ways: courseItems.handInWays })
      .from(courseItems)
      .where(where);
    return ways;
  };

  it('stays as it is for a page that does not know of files', async () => {
    const a = await begun();
    expect(await save(a, { filesNotSaid: true })).toBe('text,link,file');
    expect(await save(a, {})).toBe('text,link');
    expect(await save(a, { filesNotSaid: true })).toBe('text,link');
  });
});
