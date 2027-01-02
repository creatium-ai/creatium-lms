import { randomUUID } from 'node:crypto';
import { ErrorBody, LearnerNote, LearnerNotes } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse, seedEnrolment } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { type RouteInfo } from '../../http/route.js';

const PATH = '/me/notes';
const SECRET = 'My manager never lets me finish';

let w: World;
beforeAll(async () => {
  w = await openWorld();
});
afterAll(() => w.close());

async function learnerIn(title = 'Baking'): Promise<{ me: Actor; courseId: string }> {
  const me = await w.actor();
  const courseId = await seedCourse(w.db, me.organisationId, { title });
  await w.db
    .insert(schema.enrolments)
    .values({ organisationId: me.organisationId, userId: me.id, courseId });
  return { me, courseId };
}
const noteFor = (courseId: string, text = SECRET) => ({
  id: randomUUID(),
  courseId,
  text,
  atSeconds: 83,
});
async function written() {
  const { me, courseId } = await learnerIn();
  const res = await me.call('post', PATH, noteFor(courseId));
  expect(res.status).toBe(200);
  return { me, courseId, note: LearnerNote.parse(res.body) };
}
const codeOf = (body: unknown) => ErrorBody.parse(body).error.code;
const listOf = async (who: Actor, query = '') =>
  LearnerNotes.parse((await who.call('get', `${PATH}${query}`)).body).items;

describe('a learner’s own notes', () => {
  it('are written, found, changed and deleted', async () => {
    const { me, courseId, note } = await written();
    expect(note).toMatchObject({
      text: SECRET,
      atSeconds: 83,
      version: 1,
      course: { id: courseId, title: 'Baking', isOpen: true },
      lesson: { id: null, title: 'Baking' },
    });
    expect(await listOf(me)).toEqual([note]);
    expect(await listOf(me, `?courseId=${courseId}`)).toEqual([note]);
    expect(await listOf(me, `?courseId=${randomUUID()}`)).toEqual([]);

    const change = { text: 'Shorter', atSeconds: null, version: 1 };
    const changed = await me.call('put', `${PATH}/${note.id}`, change);
    expect(changed.body).toMatchObject({ text: 'Shorter', atSeconds: null, version: 2 });

    const gone = await me.call('delete', `${PATH}/${note.id}?version=2`);
    expect(gone.status).toBe(204);
    expect(await listOf(me)).toEqual([]);
  });

  it('refuse the second of two tabs, and keep the words of the first', async () => {
    const { me, note } = await written();
    const save = (text: string) =>
      me.call('put', `${PATH}/${note.id}`, { text, atSeconds: null, version: 1 });
    expect((await save('First tab')).status).toBe(200);
    const second = await save('Second tab');
    expect([second.status, codeOf(second.body)]).toEqual([409, 'conflict']);
    const gone = await me.call('delete', `${PATH}/${note.id}?version=1`);
    expect([gone.status, codeOf(gone.body)]).toEqual([409, 'conflict']);
    const now = await me.call('get', `${PATH}/${note.id}`);
    expect(now.body).toMatchObject({ text: 'First tab', version: 2 });
  });

  it('answer the limit as a conflict', async () => {
    const { me, courseId } = await learnerIn();
    await w.db.insert(schema.learnerNotes).values(
      Array.from({ length: 500 }, () => ({
        ...noteFor(courseId),
        organisationId: me.organisationId,
        userId: me.id,
      })),
    );
    const res = await me.call('post', PATH, noteFor(courseId));
    expect([res.status, codeOf(res.body)]).toEqual([409, 'conflict']);
  });

  it('cannot be begun on a course that is not theirs', async () => {
    const { me } = await learnerIn();
    const other = await seedEnrolment(w.db, w.org);
    for (const courseId of [other.courseId, randomUUID()]) {
      const res = await me.call('post', PATH, noteFor(courseId));
      expect([res.status, codeOf(res.body)]).toEqual([404, 'not_found']);
    }
  });
});

describe('the privacy of a note', () => {
  it.each(['admin', 'it_admin', 'author', 'auditor', 'manager'] as const)(
    'holds against the %s of the company',
    async (role) => {
      const { note } = await written();
      const somebody = await w.actor([role]);
      const path = `${PATH}/${note.id}`;
      const answers = [
        await somebody.call('get', path),
        await somebody.call('put', path, { text: 'Mine now', atSeconds: null, version: 1 }),
        await somebody.call('delete', `${path}?version=1`),
      ];
      expect(answers.map(({ status }) => status)).toEqual([404, 404, 404]);
      expect(await listOf(somebody)).toEqual([]);
    },
  );

  it('leaves no word and no trace in the log or in the audit log', async () => {
    const { me, note } = await written();
    await me.call('put', `${PATH}/${note.id}`, { text: SECRET, atSeconds: 1, version: 9 });
    await me.call('post', PATH, { ...note, text: `${SECRET}\u0000` });
    expect(JSON.stringify(w.logLines())).not.toContain(SECRET);
    const records = await w.db
      .select()
      .from(schema.auditEvents)
      .where(eq(schema.auditEvents.actorId, me.id));
    expect(records).toEqual([]);
  });

  it('has no route but the owner’s, and no tool for an assistant', () => {
    const routes = (w.server.locals.routes as RouteInfo[]).filter(({ path }) =>
      /notes(\/|$)/.test(path),
    );
    expect(new Set(routes.map(({ path }) => path))).toEqual(new Set([PATH, `${PATH}/:noteId`]));
    expect(routes.filter(({ mcp }) => mcp)).toEqual([]);
  });
});
