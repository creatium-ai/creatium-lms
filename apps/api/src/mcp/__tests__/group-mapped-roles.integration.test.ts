import { findPersonForSignIn } from '@open-lms/db';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  startIdentityProvider,
  type FakeIdentityProvider,
} from '../../__tests__/identity-provider.js';
import { auditAbout, roleRowsOf, seedMappedRole } from '../../__tests__/mapped-role.js';
import { assistantApp, assistantToken } from './assistant-app.js';
import { rpc } from './mcp-client.js';

const HOUR = 60 * 60 * 1000;

let idp: FakeIdentityProvider;
let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  idp = await startIdentityProvider();
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(async () => {
  await idp.close();
  await t.close();
});

// An assistant token carries no groups: only the web client has the groups mapper in the realm.
async function whoAmI(subject: string) {
  const token = await assistantToken(idp, subject);
  return rpc(assistantApp(t.db, idp), token, 'tools/call', {
    name: 'get_current_user',
    arguments: {},
  });
}

describe('a person who holds a role through a sign-in group, calling a tool on /mcp', () => {
  it('keeps the role rows the web sign-in gave them', async () => {
    const person = await seedMappedRole(t.db, org, 'author');
    const before = await roleRowsOf(t.db, person.userId);
    expect(before).toMatchObject([{ role: 'author' }]);

    expect((await whoAmI(person.subject)).status).toBe(200);

    expect(await roleRowsOf(t.db, person.userId)).toEqual(before);
  });

  it('gets no new audit record about their roles', async () => {
    const person = await seedMappedRole(t.db, org, 'author');
    const before = await auditAbout(t.db, person.userId);
    expect(before).toMatchObject([{ action: 'role.given' }]);

    expect((await whoAmI(person.subject)).status).toBe(200);

    expect(await auditAbout(t.db, person.userId)).toEqual(before);
  });

  it('is served with the role they hold through the group', async () => {
    const person = await seedMappedRole(t.db, org, 'author');

    const res = await whoAmI(person.subject);

    expect(JSON.parse(res.body.result.content[0].text).roles).toEqual(['author']);
  });

  it('loses its tools a day after the last sign-in, until the person signs in again', async () => {
    const person = await seedMappedRole(t.db, org, 'author', new Date(Date.now() - 25 * HOUR));
    const tools = async () => {
      const token = await assistantToken(idp, person.subject);
      const { body } = await rpc(assistantApp(t.db, idp), token, 'tools/list');
      return body.result.tools.map(({ name }: { name: string }) => name);
    };
    const me = async () => JSON.parse((await whoAmI(person.subject)).body.result.content[0].text);

    expect(await tools()).not.toContain('list_courses_i_manage');
    expect(await me()).toMatchObject({ roles: [], rolesNeedSignIn: true });

    await findPersonForSignIn(t.db, person.subject, [person.groupPath], 'first', new Date());

    expect(await tools()).toContain('list_courses_i_manage');
    expect(await me()).not.toHaveProperty('rolesNeedSignIn');
  });
});
