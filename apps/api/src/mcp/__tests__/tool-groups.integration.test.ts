import { McpConnection, McpSettings, type McpToolGroup } from '@open-lms/contracts';
import { getMcpSettings, schema } from '@open-lms/db';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  startIdentityProvider,
  type FakeIdentityProvider,
} from '../../__tests__/identity-provider.js';
import { PERSON, signedInAs, testApp } from '../../__tests__/test-app.js';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { registerMcpSettings } from '../../routes/mcp-settings.js';
import { assistantApp, assistantToken } from './assistant-app.js';
import { rpc } from './mcp-client.js';

const SETTINGS = '/admin/mcp';
const LEARNING = [
  'get_current_user',
  'get_my_learning_profile',
  'list_my_courses',
  'get_course',
  'get_my_progress',
];
const COURSES = ['list_courses_i_manage', 'get_course_content', 'get_lesson_page'];

const ALL = [...LEARNING, ...COURSES];
const sorted = (names: readonly string[]): string[] => [...names].sort();

let w: World;
let idp: FakeIdentityProvider;
let mcp: ReturnType<typeof assistantApp>;

beforeAll(async () => {
  w = await openWorld({ mcp: true });
  idp = await startIdentityProvider();
  mcp = assistantApp(w.db, idp);
});
afterAll(async () => {
  await idp.close();
  await w.close();
});

/** The person's assistant, with the token the sign-in server gave it. */
async function assistantOf(person: Actor) {
  const { externalId } =
    (await w.db.query.users.findFirst({ where: (u, { eq }) => eq(u.id, person.id) })) ?? {};
  const token = await assistantToken(idp, externalId ?? '');
  const tools = async (): Promise<string[]> => {
    const { body } = await rpc(mcp, token, 'tools/list');
    return sorted(body.result.tools.map(({ name }: { name: string }) => name));
  };
  const call = async (name: string) =>
    (await rpc(mcp, token, 'tools/call', { name, arguments: {} })).body;
  return { tools, call };
}

/** A company of its own, so no test turns off the tools of another. */
async function company() {
  const [{ id }] = await w.db.insert(schema.organisations).values({ name: 'Training' }).returning();
  const admin = await w.actor(['it_admin'], id);
  const author = await w.actor(['author'], id);
  const learner = await w.actor([], id);
  const settings = async () => McpSettings.parse((await admin.call('get', SETTINGS)).body);
  const turn =
    (on: boolean) =>
    async (...ids: McpToolGroup[]) => {
      const { enabled, claude, chatgpt, version } = await settings();
      const groups = ids.map((group) => ({ id: group, on }));
      const body = { enabled, claude, chatgpt, version, groups };
      const answer = await admin.call('patch', SETTINGS, body);
      expect(answer.status).toBe(200);
      return McpSettings.parse(answer.body);
    };
  return { id, admin, author, learner, settings, turnOff: turn(false), turnOn: turn(true) };
}

const connection = async (person: Actor) =>
  McpConnection.parse((await person.call('get', '/me/mcp-connection')).body);
const idsOf = (groups: { id: string }[] = []) => groups.map(({ id }) => id);
const namesOf = (groups: { tools: { name: string }[] }[] = []) =>
  groups.flatMap(({ tools }) => tools.map(({ name }) => name));

describe('a group of tools the company turned off', () => {
  it('is on until then, for your own learning and for courses', async () => {
    const { author, learner, settings } = await company();
    expect(await (await assistantOf(author)).tools()).toEqual(sorted(ALL));
    expect(await (await assistantOf(learner)).tools()).toEqual(sorted(LEARNING));
    const on = (await settings()).groups?.filter((group) => group.on);
    expect(idsOf(on)).toEqual(['learning', 'courses']);
  });

  it('is not listed, and a call by name is the same as for a tool there is not', async () => {
    const { author, turnOff } = await company();
    const assistant = await assistantOf(author);
    const missing = await assistant.call('list_nothing');

    await turnOff('courses');

    expect(await assistant.tools()).toEqual(sorted(LEARNING));
    const refused = await assistant.call('list_courses_i_manage');
    expect(refused.result.isError).toBe(true);
    expect(JSON.stringify(refused).replaceAll('list_courses_i_manage', 'list_nothing')).toBe(
      JSON.stringify(missing),
    );
  });

  it('comes back with the next request once it is on again', async () => {
    const { author, turnOff, turnOn } = await company();
    const assistant = await assistantOf(author);
    await turnOff('learning', 'courses');
    expect(await assistant.tools()).toEqual([]);
    await turnOn('learning', 'courses');
    expect(await assistant.tools()).toEqual(sorted(ALL));
  });

  it('takes nothing from another company, nor from the pages of its own', async () => {
    const [mine, theirs] = [await company(), await company()];
    await mine.turnOff('courses', 'learning');
    expect(await (await assistantOf(theirs.author)).tools()).toEqual(sorted(ALL));
    expect((await mine.author.call('get', '/courses')).status).toBe(200);
    expect((await mine.learner.call('get', '/me/courses')).status).toBe(200);
  });

  it('gives nobody a tool their role does not open while it is on', async () => {
    const { learner } = await company();
    const refused = await (await assistantOf(learner)).call('list_courses_i_manage');
    expect(refused.result.isError).toBe(true);
  });
});

describe('the settings of the groups', () => {
  it('answer every group that has a tool, in one order, with its tools and its switch', async () => {
    const { turnOff } = await company();
    const { groups } = await turnOff('courses');
    expect(groups?.map(({ id, on }) => [id, on])).toEqual([
      ['learning', true],
      ['courses', false],
      ['people', false],
      ['progress', false],
    ]);
    expect(namesOf(groups?.slice(0, 2))).toEqual(ALL);
    expect(groups?.[1].tools[2]).toEqual({
      name: 'get_lesson_page',
      label: 'Read a written lesson',
      does: 'reads',
    });
  });

  it('keep a group that a save does not name as it is', async () => {
    const { id, admin, turnOff, turnOn } = await company();
    const startsOff = ['people', 'progress'];
    expect((await getMcpSettings(w.db, id)).groupsOff).toEqual(startsOff);

    await turnOff('courses');
    expect((await getMcpSettings(w.db, id)).groupsOff).toEqual(['courses', ...startsOff]);
    await turnOn('courses');
    expect((await getMcpSettings(w.db, id)).groupsOff).toEqual(startsOff);

    const said = await w.db.query.auditEvents.findMany({
      where: (event, { eq }) => eq(event.actorId, admin.id),
    });
    expect(said.map(({ details }) => details)).toEqual(
      expect.arrayContaining([
        { changed: ['tools'], toolsOff: ['courses'] },
        { changed: ['tools'], toolsOn: ['courses'] },
      ]),
    );
  });

  it('leave people off when a page from before their tools saves another group', async () => {
    const { admin, turnOff, turnOn, settings } = await company();
    const assistant = await assistantOf(admin);
    await turnOff('courses');
    expect(idsOf((await settings()).groups?.filter(({ on }) => on))).toEqual(['learning']);
    expect(await assistant.tools()).toEqual(sorted(LEARNING));
    await turnOn('people');
    expect(await assistant.tools()).toContain('find_people');
  });

  it('stay as they are when an older page saves without them', async () => {
    const { admin, turnOff, settings } = await company();
    const { version } = await turnOff('courses');
    const older = { enabled: true, chatgpt: true, claude: false, version };
    expect((await admin.call('patch', SETTINGS, older)).status).toBe(200);
    const off = (await settings()).groups?.filter(({ on }) => !on);
    expect(idsOf(off)).toEqual(['courses', 'people', 'progress']);
  });

  it('are kept in the log by their ids alone', async () => {
    const { admin, turnOff } = await company();
    await turnOff('courses');
    const line = w.logLines().find((l) => l.msg === 'mcp settings saved' && l.userId === admin.id);
    expect(line).toMatchObject({ version: 1, groupsOff: ['courses', 'people', 'progress'] });
    expect(JSON.stringify(line)).not.toContain('Read a written lesson');
  });

  it.each([
    ['a group that does not exist', [{ id: 'other', on: true }]],
    ['the same group twice', ['on', 'off'].map((to) => ({ id: 'courses', on: to === 'on' }))],
  ])('refuse %s, and change nothing', async (_what, groups) => {
    const { id, admin } = await company();
    const body = { enabled: true, chatgpt: true, claude: false, version: 0, groups };
    const answer = await admin.call('patch', SETTINGS, body);
    expect([answer.status, answer.body.error.code]).toEqual([400, 'validation_failed']);
    expect(await getMcpSettings(w.db, id)).toMatchObject({ claude: true, version: 0 });
  });

  it('refuse a group this server has no tool of, as no page could show it', async () => {
    const { id: organisationId } = await company();
    const admin = signedInAs({ ...PERSON, organisationId, permissions: ['platform.manage'] });
    const { app } = testApp((api) => registerMcpSettings(api, () => w.db, 'https://x.test'), admin);
    const groups = [{ id: 'progress', on: true }];
    const body = { enabled: true, chatgpt: true, claude: false, version: 0, groups };
    const answer = await request(app).patch(SETTINGS).send(body);
    expect([answer.status, answer.body.error.code]).toEqual([400, 'validation_failed']);
    expect((await request(app).get(SETTINGS)).body).toMatchObject({ claude: true, groups: [] });
  });
});

describe('what one person is told they would get', () => {
  it('is what their assistant is offered, by their role and the switches', async () => {
    const { author, learner, turnOff } = await company();
    for (const person of [author, learner]) {
      const { groups } = await connection(person);
      expect(sorted(namesOf(groups))).toEqual(await (await assistantOf(person)).tools());
    }
    expect(idsOf((await connection(learner)).groups)).toEqual(['learning']);

    await turnOff('learning');

    expect(idsOf((await connection(author)).groups)).toEqual(['courses']);
    expect(await connection(learner)).toMatchObject({ enabled: true, groups: [] });
  });

  it('says nothing of the switches, nor of tools that are off or need another role', async () => {
    const { author, turnOff } = await company();
    await turnOff('courses');
    const { body } = await author.call('get', '/me/mcp-connection');
    expect(Object.keys(body).sort()).toEqual(['enabled', 'groups', 'providers', 'url', 'writes']);
    expect(JSON.stringify(body)).not.toMatch(/courses_i_manage|"on"|version/);
  });

  it('has no groups while assistants are off', async () => {
    const { admin, author } = await company();
    const off = { enabled: false, chatgpt: true, claude: true, version: 0 };
    await admin.call('patch', SETTINGS, off);
    expect(await connection(author)).toEqual({
      enabled: false,
      url: null,
      providers: [],
      writes: false,
      groups: [],
    });
  });
});
