import { BrandPicture, CourseWiki, MyCourseWiki } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

let w: World;
let author: Actor;
let second: Actor;
beforeAll(async () => {
  w = await openWorld();
  author = await w.actor(['author']);
  second = await w.actor(['author']);
});
afterAll(async () => {
  await w.close();
});

const words = (text: string) => ({
  type: 'doc' as const,
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

async function course() {
  const id = await seedCourse(w.db, w.org, { published: true });
  const learner = await w.actor();
  const row = { organisationId: w.org, userId: learner.id, courseId: id };
  await w.db.insert(schema.enrolments).values(row);
  const path = `/courses/${id}/wiki`;
  const start = async () => {
    const answer = await author.call('post', path);
    expect(answer.status).toBe(200);
    return CourseWiki.parse(answer.body).page?.id ?? '';
  };
  const mine = async () => MyCourseWiki.parse((await learner.call('get', `/me${path}`)).body).page;
  return { id, learner, path, start, mine };
}
const save = (actor: Actor, id: string, revision: number, text: string) =>
  actor.call('put', `/lesson-pages/${id}`, { revision, doc: words(text) });

describe('the wiki of a course', () => {
  it('is started once, and written as any page is', async () => {
    const { path, start, mine } = await course();
    expect((await author.call('get', path)).body).toEqual({ page: null });
    const id = await start();
    expect(await start()).toBe(id);
    expect(await mine()).toBeNull();

    expect((await save(author, id, 1, 'The first words')).status).toBe(200);
    const late = await save(second, id, 1, 'Other words');
    expect([late.status, late.body.error.code]).toEqual([409, 'page_changed']);
    expect((await mine())?.doc).toEqual(words('The first words'));
    expect(CourseWiki.parse((await second.call('get', path)).body).page).toMatchObject({
      id,
      isEmpty: false,
    });
  });

  it('tells a learner when it was written, without its words', async () => {
    const { learner, path, start, mine } = await course();
    const date = async () => (await learner.call('get', `/me${path}?only=date`)).body;
    const id = await start();
    expect(await date()).toEqual({ page: null });
    await save(author, id, 1, 'Words');
    expect(await date()).toEqual({ page: { editedAt: (await mine())?.editedAt } });
    expect((await learner.call('get', `/me${path}?only=words`)).status).toBe(400);
    const outsider = await w.actor();
    expect((await outsider.call('get', `/me${path}?only=date`)).status).toBe(404);
  });

  it('is only read by learners', async () => {
    const { learner, path, start } = await course();
    const id = await start();
    for (const answer of [
      await learner.call('get', path),
      await learner.call('post', path),
      await learner.call('get', `/lesson-pages/${id}`),
      await save(learner, id, 1, 'Mine'),
    ]) {
      expect(answer.status).toBe(403);
    }
  });

  it('is not there for someone without the course, and no course says why', async () => {
    const { path, start } = await course();
    await save(author, await start(), 1, 'Words');
    const outsider = await w.actor();
    const unknown = `/courses/${crypto.randomUUID()}/wiki`;
    const [refused, missing] = [
      await outsider.call('get', `/me${path}`),
      await outsider.call('get', `/me${unknown}`),
    ];
    expect([refused.status, missing.status]).toEqual([404, 404]);
    expect(refused.body.error.message).toBe(missing.body.error.message);
    expect((await author.call('get', unknown)).status).toBe(404);
    expect((await author.call('post', unknown)).status).toBe(404);
  });

  it('gives a learner the picture that is on it', async () => {
    const { learner, path, start } = await course();
    const pageId = await start();
    const [picture] = await w.db
      .insert(schema.lessonPictures)
      .values({ organisationId: w.org, contentType: 'image/png', bytes: Buffer.from('x') })
      .returning();
    const at = `/me${path}/pictures/${picture.id}`;
    expect((await learner.call('get', at)).status).toBe(404);
    const doc = { ...words('See'), content: [{ type: 'image', attrs: { pictureId: picture.id } }] };
    await w.db
      .update(schema.lessonPages)
      .set({ doc, pictureIds: [picture.id] })
      .where(eq(schema.lessonPages.id, pageId));
    const answer = await learner.call('get', at);
    expect(BrandPicture.parse(answer.body).contentType).toBe('image/png');
  });
});
