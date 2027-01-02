import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCommunityPost } from '../../__tests__/community-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { type TestDb } from '../../__tests__/test-db.js';
import { partOf, whileChanging } from '../../__tests__/while-changing.js';
import { communityPosts, communityReports, users } from '../../schema.js';
import {
  COMMUNITY_LIMITS,
  createCommunityPost,
  closeCommunityReports,
  createCommunityReply,
  deleteCommunityPost,
  listCommunityReports,
  PINNED,
  pinCommunityPost,
  readCommunityPost,
  reportCommunityPost,
} from '../index.js';
import { company, PAGE, posted, replied, RUNS } from './seeds.js';

// The in-process database has one connection. This needs TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('two at once in Community', { timeout: 60_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  beforeAll(async () => {
    pg = await openRealPostgres(url as string, 'community');
    db = pg.db as unknown as TestDb;
  });
  afterAll(() => pg?.close());

  const reply = (postId: string) => ({ id: crypto.randomUUID(), postId, text: 'Hello' });

  it('posts of one person never pass the limit together', async () => {
    const { ana } = await company(db);
    const many = Array.from({ length: COMMUNITY_LIMITS.inMinute + 5 }, () =>
      createCommunityPost(db, ana, { id: crypto.randomUUID(), title: 'Hi', text: 'Hi' }),
    );
    const written = (await Promise.all(many)).filter((one) => one === 'written');
    expect(written).toHaveLength(COMMUNITY_LIMITS.inMinute);
  });

  it('a reply sent while the post is deleted is not kept', async () => {
    const { organisationId, ana, ben } = await company(db);
    const postId = await posted(db, ana);
    const sent = await whileChanging(
      pg,
      (other) => deleteCommunityPost(partOf(other), ana, postId),
      () => createCommunityReply(db, ben, reply(postId)),
    );
    expect(sent).toBe('not_found');
    const ofCompany = eq(communityPosts.organisationId, organisationId);
    expect(await db.$count(communityPosts, ofCompany)).toBe(1);
  });

  it('a report that comes first is not lost when the writer deletes meanwhile', async () => {
    const { admin, ana, ben } = await company(db);
    const id = await posted(db, ana, 'Flour', 'Bad words');
    const deleted = await whileChanging(
      pg,
      (other) => reportCommunityPost(partOf(other), ben, id),
      () => deleteCommunityPost(db, ana, id),
    );
    expect(deleted).toBe(true);
    expect(await listCommunityReports(db, admin)).toMatchObject([
      { id, text: 'Bad words', people: 1, deleted: 'by_writer' },
    ]);
    expect(await readCommunityPost(db, ben, { id, ...PAGE })).toBeUndefined();
  });

  it('a report that comes second finds nothing, and brings nothing back', async () => {
    const { organisationId, admin, ana, ben } = await company(db);
    const postId = await posted(db, ana);
    const id = await replied(db, ana, postId, 'Bad words');
    const told = await whileChanging(
      pg,
      (other) => deleteCommunityPost(partOf(other), ana, postId),
      () => reportCommunityPost(db, ben, id),
    );
    expect(told).toBe('not_found');
    expect(await listCommunityReports(db, admin)).toEqual([]);
    const ofCompany = eq(communityReports.organisationId, organisationId);
    expect(await db.$count(communityReports, ofCompany)).toBe(0);
  });

  it('many reports and a deletion at once end as one of the two', async () => {
    const { admin, ana, person } = await company(db);
    const id = await posted(db, ana, 'Flour', 'Bad words');
    const people = await Promise.all(Array.from({ length: 6 }, () => person()));
    const [deleted, ...told] = await Promise.all([
      deleteCommunityPost(db, ana, id),
      ...people.map((me) => reportCommunityPost(db, me, id)),
    ]);
    expect(deleted).toBe(true);
    const count = told.filter((one) => one === 'reported').length;
    const waiting = await listCommunityReports(db, admin);
    expect(waiting.map(({ people: by, text }) => [by, text])).toEqual(
      count === 0 ? [] : [[count, 'Bad words']],
    );
  });

  it('a report that is closed while the writer deletes leaves no text', async () => {
    const { organisationId, admin, ana, ben } = await company(db);
    const ofCompany = eq(communityReports.organisationId, organisationId);
    const close = (on: TestDb, id: string) => closeCommunityReports(on, admin, RUNS, id);
    for (const isClosedFirst of [true, false]) {
      const id = await posted(db, ana);
      await reportCommunityPost(db, ben, id);
      const remove = (on: TestDb) => deleteCommunityPost(on, ana, id);
      const second = await whileChanging<unknown>(
        pg,
        (other) => (isClosedFirst ? close(partOf(other), id) : remove(partOf(other))),
        () => (isClosedFirst ? remove(db) : close(db, id)),
      );
      expect(second).toBe(isClosedFirst ? true : 'done');
      expect(await db.$count(communityReports, ofCompany)).toBe(0);
    }
  });

  it('a text is not kept for a person who reported it and is deleted meanwhile', async () => {
    const { organisationId, ana, ben } = await company(db);
    const id = await posted(db, ana);
    await reportCommunityPost(db, ben, id);
    const deleted = await whileChanging(
      pg,
      (other) => other.delete(users).where(eq(users.id, ben.id)),
      () => deleteCommunityPost(db, ana, id),
    );
    expect(deleted).toBe(true);
    const ofCompany = eq(communityReports.organisationId, organisationId);
    expect(await db.$count(communityReports, ofCompany)).toBe(0);
  });

  it('pins never pass the limit together, and replies go on meanwhile', async () => {
    const { organisationId, admin, ana, ben } = await company(db);
    const ids = await Promise.all(
      Array.from({ length: PINNED + 2 }, () => seedCommunityPost(db, organisationId)),
    );
    const pins = ids.map((id) => pinCommunityPost(db, admin, RUNS, { id, pinned: true }));
    const replies = [ana, ben].map((me) => createCommunityReply(db, me, reply(ids[0])));
    expect((await Promise.all(pins)).filter((one) => one === 'done')).toHaveLength(PINNED);
    expect(await Promise.all(replies)).toEqual(['written', 'written']);
  });
});
