import { AuditEventsPage, CourseModules, ErrorBody } from '@open-lms/contracts';
import { seedCourse, seedItem, seedModule } from '@open-lms/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openWorld, type World } from '../../__tests__/world.js';

let w: World;

beforeAll(async () => {
  w = await openWorld();
});
afterAll(async () => {
  await w.close();
});

const MADE_OF_MODULES = { kind: null, contentUrl: null, completionRule: null, hasModules: true };

async function divided(title: string, changes: { published?: boolean; org?: string } = {}) {
  const { org: organisationId = w.org, published = false } = changes;
  const given = { ...MADE_OF_MODULES, title, published };
  const courseId = await seedCourse(w.db, organisationId, given);
  const module = await seedModule(w.db, { organisationId, courseId }, 0, `${title} module`);
  const itemId = await seedItem(w.db, module, 0, { title: `${title} lesson` });
  return { courseId, moduleId: module.id, itemId };
}
type Divided = Awaited<ReturnType<typeof divided>>;

const pathOf = ({ courseId, moduleId }: Divided) =>
  `/courses/${courseId}/modules/${moduleId}/parts`;
const bodyOf = ({ courseId, moduleId }: Divided, changes = {}) => ({
  fromCourseId: courseId,
  fromRevision: 0,
  moduleIds: [moduleId],
  revision: 0,
  wasPublished: false,
  ...changes,
});

describe('adding parts of another course', () => {
  it('answers the course with the copies, and leaves the other as it was', async () => {
    const author = await w.actor(['author']);
    const [into, from] = [await divided('Welcome'), await divided('Fire safety')];
    const res = await author
      .call('post', pathOf(into))
      .send(bodyOf(from, { moduleIds: [from.moduleId.toUpperCase()] }));
    expect(res.status).toBe(200);
    const saved = CourseModules.parse(res.body);
    expect(saved).toMatchObject({
      courseId: into.courseId,
      revision: 1,
      modules: [
        { id: into.moduleId },
        { title: 'Fire safety module', items: [{ title: 'Fire safety lesson', started: false }] },
      ],
    });
    expect(saved.modules[1]?.items[0]?.id).not.toBe(from.itemId);

    const source = await author.call('get', `/courses/${from.courseId}/modules`);
    expect(source.body).toMatchObject({ revision: 0, modules: [{ id: from.moduleId }] });
  });

  it('names the other course in the change log', async () => {
    const admin = await w.actor(['admin']);
    const [into, from] = [await divided('Welcome'), await divided('Ladders')];
    await admin.call('post', pathOf(into)).send(bodyOf(from));
    const query = `subjectType=course&subjectId=${into.courseId}`;
    const events = await admin.call('get', `/audit-events?${query}`);
    expect(AuditEventsPage.parse(events.body).items).toMatchObject([
      {
        action: 'course.modules_changed',
        actor: { id: admin.id },
        details: { modulesAdded: '1', itemsAdded: '1', copiedFrom: from.courseId },
        within: { type: 'course', name: 'Ladders' },
      },
    ]);
  });

  it('answers for a course of another company as for one that is not there', async () => {
    const author = await w.actor(['author']);
    const into = await divided('Welcome');
    const theirs = await divided('Theirs', { org: w.otherOrg });
    const nowhere = { ...theirs, courseId: crypto.randomUUID() };
    const answers = [];
    for (const from of [theirs, nowhere]) {
      const res = await author.call('post', pathOf(into)).send(bodyOf(from));
      const { code, message, details } = ErrorBody.parse(res.body).error;
      answers.push({ status: res.status, code, message, details });
    }
    expect(answers[0]).toEqual(answers[1]);
    expect(answers[0]).toMatchObject({
      status: 404,
      code: 'not_found',
      details: [{ path: 'body.fromCourseId' }],
    });
    const other = await author.call('post', pathOf(theirs)).send(bodyOf(into));
    expect(other.status).toBe(404);
  });

  it('says which of the two courses changed, and when learners would get it', async () => {
    const author = await w.actor(['author']);
    const into = await divided('Welcome', { published: true });
    const from = await divided('Fire safety');
    const ask = async (changes: object) => {
      const res = await author.call('post', pathOf(into)).send(bodyOf(from, changes));
      const { code, details = [] } = ErrorBody.parse(res.body).error;
      return [res.status, code, details[0]?.path];
    };
    expect((await ask({ revision: 9, wasPublished: true })).slice(0, 2)).toEqual([
      409,
      'modules_changed',
    ]);
    expect(await ask({ fromRevision: 9, wasPublished: true })).toEqual([
      409,
      'conflict',
      'body.fromRevision',
    ]);
    expect(await ask({})).toEqual([409, 'conflict', 'wasPublished']);
  });

  it('is for those who make courses', async () => {
    const learner = await w.actor(['learner']);
    const [into, from] = [await divided('Welcome'), await divided('Fire safety')];
    expect((await learner.call('post', pathOf(into)).send(bodyOf(from))).status).toBe(403);
  });
});
