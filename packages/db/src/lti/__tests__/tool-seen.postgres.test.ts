import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ltiPolicy, seedLtiTool } from '../../__tests__/lti-seeds.js';
import { seedActor } from '../../__tests__/people.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { changeLtiTool, findLtiTool, type LtiToolEdit } from '../tools.js';

// The in-process database has one connection. This needs TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 40;
const was: LtiToolEdit['was'] = { allowedFields: ['email'] };
const TAKES_AWAY: LtiToolEdit = { allowedFields: [], was };
const ADDS: LtiToolEdit = { allowedFields: ['email', 'roles'], was };

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('two admins with one tool open, at once', { timeout: 120_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  let org: string;

  beforeAll(async () => {
    pg = await openRealPostgres(url as string, 'tool_seen');
    db = pg.db as unknown as TestDb;
    org = await seedOrganisation(db);
  });
  afterAll(() => pg?.close());

  it.each<[string, LtiToolEdit[]]>([
    ['the one who takes the email away goes first', [TAKES_AWAY, ADDS]],
    ['the one who adds the roles goes first', [ADDS, TAKES_AWAY]],
  ])('only one is saved: %s', async (_, edits) => {
    const actor = await seedActor(db, org, 'it_admin');
    for (let round = 0; round < ROUNDS; round += 1) {
      const { id } = await seedLtiTool(db, org, { allowedFields: ['email'] });
      const results = await Promise.all(
        edits.map((edit) => changeLtiTool(db, actor, ltiPolicy, id, edit)),
      );
      const statuses = results.map(({ status }) => status);
      expect([...statuses].sort()).toEqual(['changed', 'changed_meanwhile']);
      const saved = edits[statuses.indexOf('changed')];
      expect((await findLtiTool(db, org, id))?.allowedFields).toEqual(saved.allowedFields);
    }
  });

  const HOME = 'https://tool.example.org/launch';
  const adding = (name: string): LtiToolEdit => ({
    redirectUris: [HOME, `https://tool.example.org/${name}`],
    custom: { [name]: 'on' },
    was: { redirectUris: [HOME], custom: {} },
  });

  it('keeps the lines of the one who is first when both add an address and a parameter', async () => {
    const actor = await seedActor(db, org, 'it_admin');
    const edits = [adding('mine'), adding('theirs')];
    for (let round = 0; round < ROUNDS; round += 1) {
      const { id } = await seedLtiTool(db, org, { redirectUris: [HOME], custom: {} });
      const results = await Promise.all(
        edits.map((edit) => changeLtiTool(db, actor, ltiPolicy, id, edit)),
      );
      const statuses = results.map(({ status }) => status);
      expect([...statuses].sort()).toEqual(['changed', 'changed_meanwhile']);
      const { redirectUris, custom } = edits[statuses.indexOf('changed')];
      expect(await findLtiTool(db, org, id)).toMatchObject({ redirectUris, custom });
    }
  });
});
