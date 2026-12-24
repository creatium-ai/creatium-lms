import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { auditEvents, organisations, signInServices, vouchedAccounts } from '../../schema.js';
import { rememberVouched, servicesNotKept, vouchedFor } from '../../vouched-accounts.js';
import { runCompanies } from '../cli.js';

let t: OpenTestDb;
let maple: string;
let willow: string;
beforeAll(async () => {
  t = await openTestDb();
  maple = await seedOrganisation(t.db);
  willow = await seedOrganisation(t.db);
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(vouchedAccounts);
  await t.db.delete(signInServices);
});

const ADA = crypto.randomUUID();
const service = (alias: string, organisationId: string) =>
  t.db.insert(signInServices).values({ alias, organisationId });

async function run(args: string[], { input = '', reply = '' } = {}) {
  const said: string[] = [];
  const code = await runCompanies(args, {
    env: { DATABASE_URL: 'test-database' },
    readFile: () => undefined,
    connect: () => ({ db: t.db, close: async () => undefined }),
    confirm: async () => reply,
    readInput: async () => input,
    out: (line) => said.push(line),
  });
  return { code, said: said.join('\n') };
}
const keep = (...lines: string[]) => run(['accounts-keep'], { input: lines.join('\n') });
const kept = async (subject: string) => (await vouchedFor(t.db, subject)).map(({ alias }) => alias);

it('keeps every account of a service, and that it was done, however many there are', async () => {
  await service('maple-sso', maple);
  await service('quiet-sso', willow);
  const many = Array.from({ length: 2100 }, (_, i) => `maple-sso\taccount-${i}`);
  expect(await servicesNotKept(t.db)).toEqual(['maple-sso', 'quiet-sso']);
  const first = await keep('maple-sso', 'quiet-sso', ...many, 'end', '');
  expect(first).toMatchObject({ code: 0, said: expect.stringContaining('2100 accounts kept') });
  expect(await servicesNotKept(t.db)).toEqual([]);
  expect(await kept('account-2099')).toEqual(['maple-sso']);
  expect((await keep(...many, 'end')).code).toBe(0);
  expect(await t.db.select().from(vouchedAccounts)).toHaveLength(2100);
});

it('keeps nothing from a list that broke off', async () => {
  await service('maple-sso', maple);
  for (const lines of [[], ['maple-sso', `maple-sso\t${ADA}`]]) {
    expect((await keep(...lines)).code).toBe(1);
  }
  expect(await kept(ADA)).toEqual([]);
  expect(await servicesNotKept(t.db)).toEqual(['maple-sso']);
});

it('warns of a service without a company, and leaves out one trusted for all', async () => {
  const { code, said } = await keep(`google\t${ADA}`, `lost-sso\t${ADA}`, 'end');
  expect(code).toBe(1);
  expect(said).toMatch(/^WARNING: lost-sso has no company/);
  expect(await kept(ADA)).toEqual([]);
});

it('outlives the service, its company, and a move to another one', async () => {
  const gone = await seedOrganisation(t.db);
  await rememberVouched(t.db, ADA, [{ alias: 'sso', organisationId: gone }]);
  await rememberVouched(t.db, ADA, [{ alias: 'sso', organisationId: willow }]);
  await rememberVouched(t.db, ADA, [{ alias: 'sso', organisationId: willow }]);
  await t.db.delete(organisations).where(eq(organisations.id, gone));
  const known = await rememberVouched(t.db, ADA, []);
  expect(known).toHaveLength(2);
  expect(known.map(({ organisationId }) => organisationId)).toEqual(
    expect.arrayContaining([gone, willow]),
  );
  // Nothing is left there to have the record of it.
  expect((await run(['account-release', ADA], { reply: ADA })).code).toBe(0);
  expect(await kept(ADA)).toEqual([]);
});

it('releases an account once the operator types it again, on the record of each company', async () => {
  const [elm, oak] = [await seedOrganisation(t.db), await seedOrganisation(t.db)];
  const events = () =>
    t.db
      .select()
      .from(auditEvents)
      .where(inArray(auditEvents.organisationId, [elm, oak]));
  await rememberVouched(t.db, ADA, [
    { alias: 'maple-sso', organisationId: elm },
    { alias: 'directory:d-1', organisationId: elm },
    { alias: 'willow-sso', organisationId: oak },
    { alias: 'lost-sso', organisationId: null },
  ]);
  await rememberVouched(t.db, 'ben', [{ alias: 'maple-sso', organisationId: elm }]);
  expect((await run(['account', ADA])).said).toContain('willow-sso');
  expect((await run(['account-release', ADA], { reply: 'yes' })).code).toBe(1);
  expect(await kept(ADA)).toHaveLength(4);
  expect(await events()).toEqual([]);

  expect((await run(['account-release', ADA], { reply: ADA })).code).toBe(0);
  expect([await kept(ADA), await kept('ben')]).toEqual([[], ['maple-sso']]);
  const written = await events();
  expect(written.map(({ organisationId }) => organisationId).sort()).toEqual([elm, oak].sort());
  expect(written[0]).toMatchObject({
    action: 'organisation.account_released',
    details: { account: ADA },
  });
  expect((await run(['account-release', ADA], { reply: ADA })).code).toBe(1);
});

it.each([[['account']], [['account-release']], [['account-release', ADA, '--yes']]])(
  'explains itself for %s',
  async (args) => expect((await run(args)).code).toBe(2),
);
