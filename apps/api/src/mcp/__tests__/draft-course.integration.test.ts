import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  startIdentityProvider,
  type FakeIdentityProvider,
} from '../../__tests__/identity-provider.js';
import { giveRoleRow, seedSignedIn } from '../../__tests__/people.js';
import { assistantApp, RESOURCE } from './assistant-app.js';
import { rpc } from './mcp-client.js';

let t: OpenTestDb;
let idp: FakeIdentityProvider;
beforeAll(async () => {
  t = await openTestDb();
  idp = await startIdentityProvider();
});
afterAll(async () => {
  await idp.close();
  await t.close();
});

interface Given {
  role?: string;
  write?: boolean;
  scope?: string;
  writes?: boolean;
}

/** Everything that has to agree before an assistant may write, each of which a test can take away. */
async function author(given: Given = {}) {
  const { role = 'admin', write = true, scope = 'mcp:read mcp:write', writes = true } = given;
  const org = await seedOrganisation(t.db);
  const sub = crypto.randomUUID();
  const id = await seedSignedIn(t, org, { externalId: sub });
  await giveRoleRow(t, org, id, role);
  const on = { enabled: true, chatgpt: true, claude: true, version: 1 };
  await t.db.insert(schema.mcpSettings).values({ organisationId: org, ...on, write });
  const token = await idp.token({ sub, aud: RESOURCE, azp: 'lms-claude', scope });
  const app = assistantApp(t.db, idp, { writes });
  const courses = () =>
    t.db.select().from(schema.courses).where(eq(schema.courses.organisationId, org));
  const create = async (args: object) => {
    const call = { name: 'create_draft_course', arguments: args };
    const { body } = await rpc(app, token, 'tools/call', call);
    return body.result as { isError?: boolean; content: { text: string }[] };
  };
  const listed = async () => {
    const { body } = await rpc(app, token, 'tools/list');
    return body.result.tools as { name: string; annotations: object; inputSchema: object }[];
  };
  return { org, id, courses, create, listed };
}

describe('creating a draft course from a chat', () => {
  it('adds an unpublished course and records who did it, and through which assistant', async () => {
    const { org, id, courses, create } = await author();
    const result = await create({ title: ' Fire safety ', objectives: ['Find the exits', ''] });
    expect(result.isError).toBeFalsy();
    const [course] = await courses();
    expect(course).toMatchObject({
      title: 'Fire safety',
      objectives: ['Find the exits'],
      published: false,
    });
    expect(JSON.parse(result.content[0].text)).toEqual({
      id: course.id,
      title: 'Fire safety',
      status: 'draft',
    });
    const records = await t.db
      .select()
      .from(schema.auditEvents)
      .where(eq(schema.auditEvents.organisationId, org));
    expect(records).toMatchObject([
      { action: 'course.created', targetId: course.id, actorId: id, via: 'claude' },
    ]);
  });

  it('is announced as a tool that adds something and destroys nothing', async () => {
    const { listed } = await author();
    const tool = (await listed()).find(({ name }) => name === 'create_draft_course');
    expect(tool?.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
    });
    expect(tool?.inputSchema).toMatchObject({ required: ['title'] });
  });

  it.each<[string, Given]>([
    ['the installation does not allow writing', { writes: false }],
    ['the organisation has not turned it on', { write: false }],
    ['the person may not manage courses', { role: 'manager' }],
    ['they may not, and agreed to reading only', { role: 'manager', scope: 'mcp:read' }],
    [
      'their organisation does not, and they agreed to reading only',
      { write: false, scope: 'mcp:read' },
    ],
    [
      'the installation does not, and they agreed to reading only',
      { writes: false, scope: 'mcp:read' },
    ],
  ])('is neither offered nor possible when %s', async (_when, given) => {
    const { courses, create, listed } = await author(given);
    const names = (await listed()).map(({ name }) => name);
    expect(names).toContain('list_my_courses');
    expect(names).not.toContain('create_draft_course');
    expect((await create({ title: 'Never' })).isError).toBe(true);
    expect(await courses()).toEqual([]);
  });

  it('stops for a token already given out as soon as an admin turns it off', async () => {
    const { org, courses, create } = await author();
    await create({ title: 'First' });
    await t.db
      .update(schema.mcpSettings)
      .set({ write: false })
      .where(eq(schema.mcpSettings.organisationId, org));
    expect((await create({ title: 'Second' })).isError).toBe(true);
    expect((await courses()).map(({ title }) => title)).toEqual(['First']);
  });

  it.each([{}, { title: '' }, { title: 'x'.repeat(201) }, { title: 7 }])(
    'refuses %j and adds nothing',
    async (args) => {
      const { courses, create } = await author();
      expect((await create(args)).isError).toBe(true);
      expect(await courses()).toEqual([]);
    },
  );

  it('never takes the organisation, the content or publishing from the chat', async () => {
    const { org, courses, create } = await author();
    const other = await seedOrganisation(t.db);
    await create({ title: 'Mine', organisationId: other, published: true, content: {} });
    const [course] = await courses();
    expect(course).toMatchObject({ organisationId: org, published: false, kind: null });
  });
});
