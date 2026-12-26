import { schema } from '@open-lms/db';
import { seedCourse, seedPerson } from '@open-lms/db/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  startIdentityProvider,
  type FakeIdentityProvider,
} from '../../__tests__/identity-provider.js';
import { openWorld, type World } from '../../__tests__/world.js';
import { ask, toolsOf } from './ask.js';
import { assistantApp, assistantToken } from './assistant-app.js';
import { turn } from './switch-cases.js';

let w: World;
let idp: FakeIdentityProvider;
let courseId: string;

beforeAll(async () => {
  w = await openWorld({ mcp: true });
  idp = await startIdentityProvider();
  courseId = await seedCourse(w.db, w.org, { title: 'Fire safety' });
  for (const [displayName, email] of [
    ['Ada', 'ada@example.test'],
    [null, 'bo@example.test'],
  ] as const) {
    const userId = await seedPerson(w.db, w.org, { displayName, email, status: 'active' });
    await w.db.insert(schema.enrolments).values({ organisationId: w.org, userId, courseId });
  }
});
afterAll(async () => {
  await idp.close();
  await w.close();
});

// The guide, the risks and the consent screen say so: progress without people still names people.
it('names each learner with only progress on: by name, or by email for want of one', async () => {
  const admin = await w.actor(['admin'], w.org);
  await turn(admin, 'progress', true);
  const row = await w.db.query.users.findFirst({ where: (u, { eq }) => eq(u.id, admin.id) });
  const token = await assistantToken(idp, row?.externalId ?? '');
  const app = assistantApp(w.db, idp);

  expect((await toolsOf(app, token)).map(({ name }) => name)).not.toContain('find_people');
  const { text } = await ask(app, token, 'list_course_learners', { courseId });
  const { items } = JSON.parse(text) as { items: { name: string | null; email: string | null }[] };
  expect(items.map(({ name, email }) => [name, email])).toEqual(
    expect.arrayContaining([
      ['Ada', null],
      [null, 'bo@example.test'],
    ]),
  );
  expect(items).toHaveLength(2);
});
