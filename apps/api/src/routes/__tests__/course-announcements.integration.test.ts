import { CourseAnnouncement, CourseAnnouncements, LearnerAnnouncements } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

let w: World;
let author: Actor;
let admin: Actor;
beforeAll(async () => {
  w = await openWorld();
  author = await w.actor(['author']);
  admin = await w.actor(['admin']);
});
afterAll(async () => {
  await w.close();
});

const WORDS = { title: 'New lesson', text: 'Read https://example.test/news\n\n<b>Not bold</b>' };
const body = (more: object = {}) => ({ id: crypto.randomUUID(), ...WORDS, ...more });

async function course(published = true) {
  const id = await seedCourse(w.db, w.org, { published });
  const learner = await w.actor();
  const row = { organisationId: w.org, userId: learner.id, courseId: id };
  await w.db.insert(schema.enrolments).values(row);
  return {
    id,
    learner,
    path: `/courses/${id}/announcements`,
    mine: `/me/courses/${id}/announcements`,
  };
}

describe('what a learner reads', () => {
  it('is the words as they were written, newest first, a page at a time', async () => {
    const { learner, path, mine } = await course();
    const ids = [body({ title: 'One' }), body({ title: 'Two' }), body({ title: 'Three' })];
    for (const one of ids) {
      expect((await author.call('post', path, one)).status).toBe(201);
    }
    const first = LearnerAnnouncements.parse((await learner.call('get', `${mine}?limit=2`)).body);
    expect(first.items.map(({ title, text }) => [title, text])).toEqual([
      ['Three', WORDS.text],
      ['Two', WORDS.text],
    ]);
    const cursor = encodeURIComponent(first.nextCursor ?? '');
    const rest = await learner.call('get', `${mine}?limit=2&cursor=${cursor}`);
    expect(rest.body).toMatchObject({ items: [{ title: 'One' }], nextCursor: null });
    expect((await learner.call('get', `${mine}?cursor=nonsense`)).status).toBe(400);
  });

  it('is nothing, and no hint of it, without access now', async () => {
    const { id, learner, path, mine } = await course();
    await author.call('post', path, body());
    const outsider = await w.actor();
    const unknown = `/me/courses/${crypto.randomUUID()}/announcements`;
    const [refused, missing] = [
      await outsider.call('get', mine),
      await outsider.call('get', unknown),
    ];
    expect([refused.status, missing.status]).toEqual([404, 404]);
    expect(refused.body.error.message).toBe(missing.body.error.message);
    expect((await author.call('get', mine)).status).toBe(404);

    const enrolment = eq(schema.enrolments.userId, learner.id);
    await w.db
      .update(schema.enrolments)
      .set({ endsAt: new Date(0) })
      .where(enrolment);
    expect((await learner.call('get', mine)).status).toBe(404);
    await w.db.update(schema.enrolments).set({ endsAt: null }).where(enrolment);
    expect((await learner.call('get', mine)).status).toBe(200);
    await w.db.update(schema.courses).set({ published: false }).where(eq(schema.courses.id, id));
    expect((await learner.call('get', mine)).status).toBe(404);
  });
});

describe('who may write', () => {
  it('is only someone who may change the course', async () => {
    const { learner, path } = await course();
    const manager = await w.actor(['manager']);
    for (const person of [learner, manager]) {
      expect((await person.call('post', path, body())).status).toBe(403);
      expect((await person.call('get', path)).status).toBe(403);
    }
  });

  it.each([
    ['no title', { title: ' ' }],
    ['a title of two lines', { title: 'a\nb' }],
    ['a long title', { title: 'a'.repeat(81) }],
    ['a long text', { text: 'a'.repeat(2001) }],
    ['a hidden character', { text: 'a\u0000b' }],
    ['something else', { html: '<b>' }],
  ])('and not with %s', async (_what, more) => {
    const { path } = await course();
    expect((await author.call('post', path, body(more))).status).toBe(400);
  });
});

describe('sending', () => {
  it('reaches the inbox once and never again on an edit', async () => {
    const { learner, path } = await course();
    const wanted = body({ notify: true });
    const first = await admin.call('post', path, wanted);
    const again = await admin.call('post', path, wanted);
    expect([first.status, again.status]).toEqual([201, 201]);
    expect(CourseAnnouncement.parse(first.body).sent).toMatchObject({ recipients: 1, opened: 0 });
    const edit = { title: 'Changed', text: WORDS.text, was: WORDS };
    expect((await author.call('put', `${path}/${wanted.id}`, edit)).status).toBe(200);
    const inbox = await learner.call('get', '/me/notifications');
    expect(inbox.body.items).toHaveLength(1);
    expect(inbox.body.items[0]).toMatchObject({ title: WORDS.title });
    await learner.call('put', `/me/notifications/${wanted.id}/opened`);
    const { items } = CourseAnnouncements.parse((await admin.call('get', path)).body);
    expect(items).toMatchObject([{ title: 'Changed', sent: { opened: 1 } }]);
  });

  it.each([
    ['with an emoji in a long text', `🎉 ${'a'.repeat(400)}`, `🎉 ${'a'.repeat(296)}…`],
    ['of fewer than 300 characters, many of them emojis', '😀'.repeat(200), `${'😀'.repeat(149)}…`],
  ])('leaves an inbox that opens, %s', async (_what, text, message) => {
    const { learner, path } = await course();
    expect((await admin.call('post', path, body({ text, notify: true }))).status).toBe(201);
    const inbox = await learner.call('get', '/me/notifications');
    expect([inbox.status, inbox.body.items?.[0]?.message]).toEqual([200, message]);
  });

  it.each(['\u2028', '\u2029', '\u0085'])(
    'takes no title that the inbox could not show: %j between the words',
    async (separator) => {
      const { learner, path } = await course();
      const title = `New${separator}lesson`;
      const refused = await admin.call('post', path, body({ title, notify: true }));
      expect(refused.status).toBe(400);
      const sent = await admin.call('post', path, body({ notify: true }));
      const edit = { ...WORDS, title, was: WORDS };
      expect((await admin.call('put', `${path}/${sent.body.id}`, edit)).status).toBe(400);
      for (const [person, inbox] of [
        [learner, '/me/notifications'],
        [admin, '/admin/notifications'],
      ] as const) {
        const read = await person.call('get', inbox);
        expect(read.status).toBe(200);
        expect(read.body.items[0].title).toBe(WORDS.title);
      }
    },
  );

  it('refuses a second try that asks for something else', async () => {
    const { learner, path } = await course();
    const wanted = body();
    await admin.call('post', path, wanted);
    for (const more of [{ title: 'Another' }, { notify: true }]) {
      const again = await admin.call('post', path, { ...wanted, ...more });
      expect([again.status, again.body.error.details]).toEqual([
        409,
        [{ path: 'body.id', message: expect.any(String) }],
      ]);
    }
    expect((await learner.call('get', '/me/notifications')).body.items).toEqual([]);
  });

  it('is only for who may send notifications; an author still posts without', async () => {
    const { learner, path } = await course();
    const refused = await author.call('post', path, body({ notify: true }));
    expect([refused.status, refused.body.error.code]).toEqual([403, 'forbidden']);
    expect((await author.call('get', path)).body.items).toEqual([]);
    const posted = await author.call('post', path, body());
    expect([posted.status, posted.body.sent]).toEqual([201, null]);
    expect((await learner.call('get', '/me/notifications')).body.items).toEqual([]);
  });

  it('tells how many got and opened it only to who may see progress', async () => {
    const { path } = await course();
    const wanted = body({ notify: true });
    await admin.call('post', path, wanted);
    const seenBy = async (person: Actor) => (await person.call('get', path)).body.items[0].sent;
    const at = expect.any(String);
    const counts = { at, recipients: 1, opened: 0 };
    expect(await seenBy(author)).toEqual({ at });
    expect(await seenBy(admin)).toEqual(counts);
    expect(await seenBy(await w.actor(['author', 'manager']))).toEqual(counts);
    const one = `${path}/${wanted.id}`;
    const edit = { title: 'Changed', text: WORDS.text, was: WORDS };
    expect((await author.call('put', one, edit)).body.sent).toEqual({ at });
    expect((await admin.call('put', one, edit)).body.sent).toEqual(counts);
  });

  it('needs a published course', async () => {
    const { path } = await course(false);
    const res = await admin.call('post', path, body({ notify: true }));
    expect(res.status).toBe(409);
    expect(res.body.error.details).toMatchObject([{ path: 'body.notify' }]);
    expect((await author.call('post', path, body())).status).toBe(201);
  });
});

describe('changing and deleting', () => {
  it('refuses the second of two people, and what is gone', async () => {
    const { path } = await course();
    const wanted = body();
    await author.call('post', path, wanted);
    const one = `${path}/${wanted.id}`;
    const by = (title: string) => author.call('put', one, { ...WORDS, title, was: WORDS });
    expect((await by('Mine')).status).toBe(200);
    expect((await by('Theirs')).status).toBe(409);
    expect((await author.call('delete', one)).status).toBe(204);
    expect((await author.call('delete', one)).status).toBe(404);
    expect((await by('Mine')).status).toBe(404);
  });
});
