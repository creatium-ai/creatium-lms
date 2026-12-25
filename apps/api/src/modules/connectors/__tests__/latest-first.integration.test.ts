import { randomBytes } from 'node:crypto';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { githubProvider, jiraProvider } from '@open-lms/connectors/providers';
import {
  startFakeAccounts,
  type FakeAccounts,
  type FakeProvider,
} from '@open-lms/connectors/testing';
import { latestOwnRecords, schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { secretBox } from '../secret-box.js';
import { syncDue } from '../sync.js';

let t: OpenTestDb;
let fake: FakeAccounts;
beforeAll(async () => {
  t = await openTestDb();
});
afterEach(() => fake.close());
afterAll(() => t.close());

/** The five latest tickets after one sync of one account, whose service answers with `data`. */
async function latestAfterSync(
  provider: FakeProvider & ('github' | 'jira'),
  data: FakeAccounts['data'],
): Promise<string[]> {
  fake = await startFakeAccounts(provider);
  fake.tokens.set('lasting', 'ada');
  fake.data = data;
  const organisationId = await seedOrganisation(t.db);
  const userId = await seedPerson(t.db, organisationId, { status: 'active' });
  const box = secretBox(randomBytes(32));
  const at = { organisationId, provider };
  const { clientId, clientSecret } = fake.app;
  await t.db
    .insert(schema.connectorApps)
    .values({ ...at, clientId, ...box.seal(clientSecret, { ...at, use: 'app' }) });
  await t.db
    .insert(schema.connectorConnections)
    .values({ ...at, userId, coachesMayUse: true, ...box.seal('lasting', { ...at, userId }) });
  const personal = {
    returnUrl: 'https://lms.example.test/connections/return',
    providers: [githubProvider(), jiraProvider()],
  };
  await syncDue(t.db, { box, personal }, () => {});
  const ask = { organisationId, userId, kind: 'ticket' as const, limit: 5 };
  return (await latestOwnRecords(t.db, ask)).map(({ title }) => title);
}

const day = (n: number) => `2026-12-${String(n).padStart(2, '0')}T10:00:00`;

it('puts a pull request of today before five older issues at GitHub', async () => {
  const found = (id: number, title: string, on: number) => ({
    id,
    title,
    html_url: `https://github.com/acme/app/issues/${id}`,
    updated_at: `${day(on)}Z`,
  });
  const latest = await latestAfterSync('github', (_account, { searchParams }) => ({
    items: searchParams.get('q')?.startsWith('is:issue')
      ? [9, 8, 7, 6, 5].map((on) => found(on, `Issue of ${on}`, on))
      : [found(100, 'Pull request of 10', 10)],
  }));
  expect(latest).toEqual([
    'Pull request of 10',
    'Issue of 9',
    'Issue of 8',
    'Issue of 7',
    'Issue of 6',
  ]);
});

it('puts the issues of two Jira sites in one order', async () => {
  const site = (id: string) => ({
    id,
    name: id,
    url: `https://${id}.atlassian.net`,
    scopes: ['read:jira-work'],
  });
  const found = (n: number) => ({
    id: String(n),
    key: `APP-${n}`,
    fields: { summary: 'Fix', updated: `${day(n)}.000+0000` },
  });
  const latest = await latestAfterSync('jira', (_account, { pathname }) => {
    if (pathname.endsWith('/accessible-resources')) {
      return [site('one'), site('two')];
    }
    return { issues: pathname.includes('/one/') ? [found(8), found(6)] : [found(9), found(7)] };
  });
  expect(latest).toEqual(['APP-9 Fix', 'APP-8 Fix', 'APP-7 Fix', 'APP-6 Fix']);
});
