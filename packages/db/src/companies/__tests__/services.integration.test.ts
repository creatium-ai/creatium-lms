import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { openTestDb, type OpenTestDb } from '../../__tests__/test-db.js';
import { auditEvents, organisations } from '../../schema.js';
import { organisationOfService } from '../../sign-in-services.js';
import { runCompanies } from '../cli.js';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
  await t.db.insert(organisations).values([
    { name: 'Maple School', slug: 'maple' },
    { name: 'Willow School', slug: 'willow' },
  ]);
});
afterAll(() => t.close());

async function run(...args: string[]) {
  const said: string[] = [];
  const code = await runCompanies(args, {
    env: { DATABASE_URL: 'test-database' },
    readFile: () => undefined,
    connect: () => ({ db: t.db, close: async () => undefined }),
    confirm: async () => undefined,
    readInput: async () => '',
    out: (line) => said.push(line),
  });
  return { code, said: said.join('\n') };
}

it('gives a sign-in service one company, and never moves it by itself', async () => {
  expect((await run('sign-in', 'maple', 'maple-sso')).code).toBe(0);
  const maple = await organisationOfService(t.db, 'maple-sso');
  expect(maple).toBeDefined();
  expect((await run('sign-in', 'maple', 'maple-sso')).code).toBe(0);
  expect((await run('sign-in', 'willow', 'maple-sso')).code).toBe(1);
  expect(await organisationOfService(t.db, 'maple-sso')).toBe(maple);
  expect((await run('sign-in', 'nowhere', 'other-sso')).code).toBe(1);
  expect((await run('sign-in-remove', 'maple-sso')).code).toBe(0);
  expect((await run('sign-in', 'willow', 'maple-sso')).code).toBe(0);
  expect(await organisationOfService(t.db, 'maple-sso')).not.toBe(maple);
});

it('records each change with the company it was made for, without the name of the service', async () => {
  await t.db.insert(organisations).values([
    { name: 'Cedar School', slug: 'cedar' },
    { name: 'Alder School', slug: 'alder' },
  ]);
  const recorded = async (slug: string) => {
    const [{ id }] = await t.db.select().from(organisations).where(eq(organisations.slug, slug));
    const rows = await t.db.select().from(auditEvents).where(eq(auditEvents.organisationId, id));
    for (const row of rows) {
      const nobody = { actorType: 'person', actorId: null, requestId: null };
      expect(row).toMatchObject({
        ...nobody,
        targetType: 'organisation',
        targetId: id,
        details: {},
      });
    }
    return rows.map(({ action }) => action).sort();
  };
  const SET = 'organisation.sign_in_service_set';
  const REMOVED = 'organisation.sign_in_service_removed';

  await run('sign-in', 'cedar', 'cedar-sso');
  expect(await recorded('cedar')).toEqual([SET]);

  // Said again, another company's, or nobody's: nothing changes.
  await run('sign-in', 'cedar', 'cedar-sso');
  await run('sign-in', 'alder', 'cedar-sso');
  await run('sign-in', 'nowhere', 'new-sso');
  await run('sign-in-remove', 'new-sso');
  expect([await recorded('cedar'), await recorded('alder')]).toEqual([[SET], []]);

  await run('sign-in-remove', 'cedar-sso');
  await run('sign-in-remove', 'cedar-sso');
  await run('sign-in', 'alder', 'cedar-sso');
  expect([await recorded('cedar'), await recorded('alder')]).toEqual([[REMOVED, SET], [SET]]);
});

it('warns about each service without a company, and not about one trusted for all', async () => {
  const checked = await run('services', 'maple-sso', 'google', 'lost-sso');
  expect(checked.code).toBe(1);
  expect(checked.said).toContain('maple-sso\twillow');
  expect(checked.said.match(/WARNING: .* has no company/g)).toEqual([
    'WARNING: lost-sso has no company',
  ]);
  expect((await run('services', 'maple-sso', 'google')).code).toBe(0);
});

it.each([[['sign-in']], [['sign-in', 'maple']], [['sign-in-remove']], [['services', '--yes']]])(
  'explains itself for %s',
  async (args) => {
    expect((await run(...args)).code).toBe(2);
  },
);
