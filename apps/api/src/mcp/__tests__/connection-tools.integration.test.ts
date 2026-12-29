import { McpConnection, permissionsOf, type Role } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation } from '@open-lms/db/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PERSON, signedInAs } from '../../__tests__/test-app.js';
import { createApp } from '../../app.js';
import { type Changes } from '../../auth/assistant-grant.js';
import { testAccess } from './access-fixture.js';

interface Allowed {
  server: Changes;
  company: Partial<typeof schema.mcpSettings.$inferInsert>;
  role: Role;
}
const ALL_ON: Allowed = {
  server: { writes: true, edits: true },
  company: { write: true },
  role: 'author',
};

let t: Awaited<ReturnType<typeof openTestDb>>;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

/** What a person is told before they connect an assistant, in a company of its own. */
async function connection({ server, company, role }: Allowed): Promise<McpConnection> {
  const organisationId = await seedOrganisation(t.db);
  const on = { enabled: true, chatgpt: true, claude: true, version: 1 };
  await t.db.insert(schema.mcpSettings).values({ organisationId, ...on, ...company });
  const permissions = permissionsOf([role]);
  const authenticate = signedInAs({ ...PERSON, organisationId, roles: [role], permissions });
  const mcp = { ...testAccess(authenticate), ...server };
  const app = createApp({ db: t.db, authenticate, mcp });
  const { body } = await request(app).get('/me/mcp-connection').expect(200);
  return McpConnection.parse(body);
}

describe('whether a person can change drafts through an assistant', () => {
  it.each(['author', 'admin'] as const)(
    'is said to who is %s once the server and the company allow it',
    async (role) => {
      expect(await connection({ ...ALL_ON, role })).toMatchObject({ enabled: true, writes: true });
    },
  );

  it.each<[string, Partial<Allowed>]>([
    ['the server allows new drafts only', { server: { writes: true, edits: false } }],
    ['the company did not turn it on', { company: { write: false } }],
    ['the company turned the tools for courses off', { company: { groupsOff: ['courses'] } }],
    ['they are a manager, who may not manage courses', { role: 'manager' }],
  ])('is denied when %s', async (_why, change) => {
    const { company = {} } = change;
    const allowed = { ...ALL_ON, ...change, company: { ...ALL_ON.company, ...company } };
    expect(await connection(allowed)).toMatchObject({ enabled: true, writes: false });
  });

  it('is denied when the company has assistants off, so that nothing is offered', async () => {
    const off = { ...ALL_ON, company: { write: true, enabled: false } };
    expect(await connection(off)).toMatchObject({ enabled: false, writes: false, groups: [] });
  });
});
