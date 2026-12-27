import { eq } from 'drizzle-orm';
import { type PgColumn, type PgTable } from 'drizzle-orm/pg-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { schema } from '@open-lms/db';
import { ltiOptions } from '../../__tests__/lti-tool.js';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const UNSEEN = '\u200b';
/** Written with a joiner, as many names are. */
const JOINED = 'علی\u200cرضا';
const PAGE = 'https://quiz.example.org/lti/launch';
const TOOL = {
  name: 'Quiz',
  loginUrl: PAGE,
  redirectUris: [PAGE],
  targetLinkUri: PAGE,
  key: { kind: 'jwks_url', url: PAGE },
  custom: {},
  allowedFields: [],
};
const LINK = { kind: 'link', url: 'https://example.org/a', completionRule: 'on_open' };

let w: World;
let admin: Actor;
beforeAll(async () => {
  w = await openWorld({ lti: ltiOptions() });
  admin = await w.actor(['admin', 'it_admin']);
});
afterAll(() => w.close());

const refusedAt = (field: string) => ({
  status: 400,
  body: {
    error: {
      code: 'validation_failed',
      details: [{ path: `body.${field}`, message: 'Use at least one character that can be seen' }],
    },
  },
});

let people = 0;
interface Kind {
  what: string;
  path: string;
  field: string;
  /** What makes a new one. */
  made: () => object;
  /** Another field to change, sent alone and beside the name. */
  other: object;
  table: PgTable & { id: PgColumn };
}
const KINDS: Kind[] = [
  {
    what: 'a person',
    path: '/people',
    field: 'displayName',
    made: () => ({ email: `p${(people += 1)}@example.test` }),
    other: { email: 'other@example.test' },
    table: schema.users,
  },
  {
    what: 'a team',
    path: '/org-units',
    field: 'name',
    made: () => ({ kind: 'team' }),
    other: { kind: 'division' },
    table: schema.orgUnits,
  },
  {
    what: 'a course',
    path: '/courses',
    field: 'title',
    made: () => ({}),
    other: { description: 'New' },
    table: schema.courses,
  },
  {
    what: 'a learning path',
    path: '/learning-paths',
    field: 'title',
    made: () => ({}),
    other: { description: 'New' },
    table: schema.learningPaths,
  },
  {
    what: 'an item of the library',
    path: '/library-items',
    field: 'title',
    made: () => ({ content: LINK }),
    other: { description: 'New' },
    table: schema.libraryItems,
  },
  {
    what: 'an outside tool',
    path: '/admin/lti/tools',
    field: 'name',
    made: () => TOOL,
    other: { custom: { unit: 'a' } },
    table: schema.ltiTools,
  },
];

describe.each(KINDS)('$what', ({ path, field, made, other, table }) => {
  const make = async (name: string) => {
    const answer = await admin.call('post', path, { ...made(), [field]: name });
    return { answer, at: `${path}/${(answer.body as { id: string }).id}` };
  };

  it('is not made with a name nobody can see', async () => {
    expect((await make(UNSEEN)).answer).toMatchObject(refusedAt(field));
  });

  it('can have a joiner in its name', async () => {
    expect((await make(JOINED)).answer).toMatchObject({ status: 201, body: { [field]: JOINED } });
  });

  it('does not get such a name later', async () => {
    const { at } = await make('First');
    expect(await admin.call('patch', at, { [field]: UNSEEN })).toMatchObject(refusedAt(field));
    expect(await admin.call('patch', at, { [field]: `${JOINED} 2` })).toMatchObject({
      status: 200,
    });
  });

  it('that has one from before can be changed, also with its name sent along', async () => {
    const { answer, at } = await make('Before');
    const { id } = answer.body as { id: string };
    await w.db
      .update(table)
      .set({ [field]: UNSEEN })
      .where(eq(table.id, id));
    const both = await admin.call('patch', at, { ...other, [field]: UNSEEN });
    expect(both).toMatchObject({ status: 200, body: { ...other, [field]: UNSEEN } });
    // Another one nobody can see is a new name.
    expect(await admin.call('patch', at, { [field]: '\u2060' })).toMatchObject(refusedAt(field));
    expect(await admin.call('patch', at, { [field]: 'Seen' })).toMatchObject({ status: 200 });
  });
});

describe('the modules of a course', () => {
  const { courseItems, courseModules, courses } = schema;
  const start = async () => {
    const made = await admin.call('post', '/courses', { title: 'Ropes' });
    return `/courses/${(made.body as { id: string }).id}/modules`;
  };
  const save = (path: string, revision: number, modules: object[]) =>
    admin.call('put', path, { revision, modules });
  const lesson = { title: 'Knots', content: LINK };

  it('and their lessons have names that can be seen', async () => {
    const path = await start();
    expect(await save(path, 0, [{ title: UNSEEN, items: [lesson] }])).toMatchObject(
      refusedAt('modules.0.title'),
    );
    const items = [lesson, { ...lesson, title: UNSEEN }];
    expect(await save(path, 0, [{ title: 'One', items }])).toMatchObject(
      refusedAt('modules.0.items.1.title'),
    );
  });

  it('are saved with the names they had before, wherever they are moved', async () => {
    const path = await start();
    const items = [lesson, lesson];
    const first = await save(path, 0, [{ title: 'One', items }]);
    const { revision, modules } = first.body as {
      revision: number;
      modules: { id: string; items: { id: string }[] }[];
    };
    const [module] = modules;
    await w.db.update(courseModules).set({ title: UNSEEN }).where(eq(courseModules.id, module.id));
    await w.db
      .update(courseItems)
      .set({ title: UNSEEN })
      .where(eq(courseItems.id, module.items[0].id));
    const kept = module.items.map(({ id }, at) => ({ id, title: at === 0 ? UNSEEN : 'Knots' }));
    const moved = [
      { title: 'New first', items: [kept[1]] },
      { id: module.id, title: UNSEEN, items: [kept[0]] },
    ];
    expect(await save(path, revision, moved)).toMatchObject({ status: 200 });
    const other = [...moved, { title: 'Last', items: [{ ...lesson, title: UNSEEN }] }];
    expect(await save(path, revision + 1, other)).toMatchObject(
      refusedAt('modules.2.items.0.title'),
    );
  });

  it('and a course that was changed meanwhile says that first', async () => {
    const path = await start();
    await save(path, 0, [{ title: 'One', items: [lesson] }]);
    expect(await save(path, 0, [{ title: UNSEEN, items: [lesson] }])).toMatchObject({
      status: 409,
    });
    expect(await w.db.$count(courses)).toBeGreaterThan(0);
  });
});

describe('what is set as a whole', () => {
  const coach = { isOn: true, url: null };

  it('is a coach with a name that can be seen', async () => {
    const at = '/admin/ai-coach';
    expect(await admin.call('put', at, { ...coach, name: UNSEEN })).toMatchObject(
      refusedAt('name'),
    );
    await admin.call('put', at, { ...coach, name: 'Kit' });
    await w.db.update(schema.aiCoaches).set({ name: UNSEEN });
    const off = await admin.call('put', at, { isOn: false, url: null, name: UNSEEN });
    expect(off.status).toBeLessThan(300);
  });

  it('is a label of a token that can be seen, or none', async () => {
    const at = '/admin/scim/tokens';
    expect(await admin.call('post', at, { label: UNSEEN })).toMatchObject(refusedAt('label'));
    expect(await admin.call('post', at, {})).toMatchObject({ status: 201 });
  });

  it('is a company with a name that can be seen', async () => {
    const before = (await admin.call('get', '/admin/setup')).body as { version: number };
    const body = { version: before.version, finish: false };
    expect(await admin.call('put', '/admin/setup', { ...body, name: UNSEEN })).toMatchObject(
      refusedAt('name'),
    );
  });
});

describe('the reason of a completion by hand', () => {
  it('can be seen, and one from before stays when the day changes', async () => {
    const made = await admin.call('post', '/courses', { title: 'Ropes', content: LINK });
    const courseId = (made.body as { id: string }).id;
    await admin.call('post', `/courses/${courseId}/publish`);
    const { enrolments } = schema;
    await w.db.insert(enrolments).values({ organisationId: w.org, userId: admin.id, courseId });
    const at = `/courses/${courseId}/enrolments/${admin.id}/completion`;
    const mark = { day: '2026-01-05', reason: 'Shown on site' };
    expect(await admin.call('put', at, { ...mark, reason: UNSEEN })).toMatchObject(
      refusedAt('reason'),
    );
    expect(await admin.call('put', at, mark)).toMatchObject({ status: 200 });
    await w.db
      .update(enrolments)
      .set({ completedReason: UNSEEN })
      .where(eq(enrolments.courseId, courseId));
    const was = { ...mark, reason: UNSEEN };
    const later = { day: '2026-01-06', reason: UNSEEN, was };
    expect(await admin.call('put', at, later)).toMatchObject({ status: 200 });
  });
});
