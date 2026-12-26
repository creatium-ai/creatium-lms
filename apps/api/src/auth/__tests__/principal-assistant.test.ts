import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auditAbout, roleRowsOf, seedMappedRole } from '../../__tests__/mapped-role.js';
import { loadAssistantPrincipal, loadPrincipal } from '../principal.js';

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

const withoutGroups = (subject: string) => ({
  subject,
  emailVerified: false,
  assistantClient: 'claude' as const,
});

describe('loadAssistantPrincipal', () => {
  it('reads a role held through a sign-in group from the stored rows', async () => {
    const person = await seedMappedRole(t.db, org, 'author');

    const principal = await loadAssistantPrincipal(t.db, withoutGroups(person.subject));

    expect(principal).toMatchObject({ id: person.userId, roles: ['author'] });
    expect(principal.permissions).toContain('courses.manage');
  });

  it('leaves the role out a day after the last web sign-in, and says so', async () => {
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const person = await seedMappedRole(t.db, org, 'author', yesterday);

    const principal = await loadAssistantPrincipal(t.db, withoutGroups(person.subject));

    expect(principal).toMatchObject({ roles: [], permissions: [], rolesNeedSignIn: true });
    expect(await roleRowsOf(t.db, person.userId)).toMatchObject([{ role: 'author' }]);
  });

  it('leaves the role rows as they were when the claims carry no groups', async () => {
    const person = await seedMappedRole(t.db, org, 'author');
    const before = await roleRowsOf(t.db, person.userId);

    await loadAssistantPrincipal(t.db, withoutGroups(person.subject));

    expect(await roleRowsOf(t.db, person.userId)).toEqual(before);
  });

  it('writes no audit record when the claims carry no groups', async () => {
    const person = await seedMappedRole(t.db, org, 'author');
    const before = await auditAbout(t.db, person.userId);

    await loadAssistantPrincipal(t.db, withoutGroups(person.subject));

    expect(await auditAbout(t.db, person.userId)).toEqual(before);
  });

  it('gives no mapped role even when the claims name its group', async () => {
    const person = await seedMappedRole(t.db, org, 'author');
    await loadPrincipal(t.db, withoutGroups(person.subject));
    const claims = { ...withoutGroups(person.subject), groups: [person.groupPath] };

    const principal = await loadAssistantPrincipal(t.db, claims);

    expect(principal.roles).toEqual([]);
    expect(await roleRowsOf(t.db, person.userId)).toEqual([]);
  });

  it('links an invited person by the verified email in the claims', async () => {
    const email = 'assistant-first@example.test';
    const id = await seedPerson(t.db, org, { email });

    const principal = await loadAssistantPrincipal(t.db, {
      subject: 'assistant-first-subject',
      assistantClient: 'claude',
      email,
      emailVerified: true,
    });

    expect(principal.id).toBe(id);
  });
});

describe('loadPrincipal, for a web token', () => {
  it('notes the sign-in the token names, and never one that is still to come', async () => {
    const person = await seedMappedRole(t.db, org, 'author', new Date(0));
    const visit = async (authTime: number) => {
      const claims = { ...withoutGroups(person.subject), groups: [person.groupPath], authTime };
      await loadPrincipal(t.db, claims);
      const [{ signedInAt }] = await roleRowsOf(t.db, person.userId);
      return signedInAt?.getTime() ?? 0;
    };
    const now = Date.now();
    const anHourAgo = Math.floor(now / 1000) - 3600;

    expect(await visit(anHourAgo)).toBe(anHourAgo * 1000);
    const ahead = await visit(anHourAgo + 7200);
    expect(ahead).toBeGreaterThanOrEqual(now);
    expect(ahead).toBeLessThanOrEqual(Date.now());
  });

  it('still withdraws a mapped role when the claims carry no groups', async () => {
    const person = await seedMappedRole(t.db, org, 'author');

    const principal = await loadPrincipal(t.db, withoutGroups(person.subject));

    expect(principal.roles).toEqual([]);
    expect(await roleRowsOf(t.db, person.userId)).toEqual([]);
  });
});
