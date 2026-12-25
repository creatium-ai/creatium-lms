import { type ContextField, type ContextSource } from '@open-lms/contracts';
import { personPrincipal, recordConsent, schema, type RecordKind } from '@open-lms/db';
import {
  COACH_CONTENT,
  openTestDb,
  seedCourse,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '@open-lms/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { launchClaims } from '../../../__tests__/context-launch-world.js';
import { testLaunchKey } from '../../../__tests__/launch-key.js';
import { type LogEntry } from '../../../http/request-context.js';
import { issueContextLaunch } from '../context-launch.js';
import { type LaunchKey } from '../launch-keys.js';

const NOW = new Date('2026-12-21T10:00:00.000Z');
const RECORD_FIELDS: ContextField[] = ['accounts', 'deals', 'docs', 'tickets'];
const KINDS: RecordKind[] = ['account', 'deal', 'doc', 'ticket', 'meeting'];
const EVERYTHING = {
  accounts: [{ id: 'account-1', title: 'ann account' }],
  deals: [{ id: 'deal-1', title: 'ann deal' }],
  docs: [{ id: 'doc-1', title: 'ann doc' }],
  tickets: [{ id: 'ticket-1', title: 'ann ticket' }],
};

let t: OpenTestDb;
let key: LaunchKey;
let org: string;
let ann: string;
let courseId: string;
let logged: LogEntry[];

/** A working account of one person that holds one record of every kind. */
async function connect(organisationId: string, userId: string, name: string): Promise<void> {
  const [{ id: connectionId }] = await t.db
    .insert(schema.connectorConnections)
    .values({
      organisationId,
      userId,
      provider: 'example',
      sealedKey: 'sealed',
      sealedWith: 'k1',
      lastSyncedAt: sql`now()`,
      coachesMayUse: true,
    })
    .returning();
  await t.db.insert(schema.connectorRecords).values(
    KINDS.map((kind) => ({
      connectionId,
      organisationId,
      kind,
      externalId: `${kind}-1`,
      title: `${name} ${kind}`,
      allowedPrincipals: [personPrincipal(userId)],
    })),
  );
}

async function agree(userId = ann, organisationId = org): Promise<void> {
  const sources: ContextSource[] = ['crm', 'docs', 'tickets'];
  for (const source of sources) {
    const answer = { organisationId, userId, source, granted: true, noticeVersion: 'v1' };
    await recordConsent(t.db, answer);
  }
}

const allow = (allowedFields: ContextField[]) =>
  t.db
    .insert(schema.contextPolicies)
    .values({ organisationId: org, itemId: courseId, allowedFields });

const launch = (installMode = 'connected') =>
  issueContextLaunch(
    t.db,
    { key, installMode },
    {
      organisationId: org,
      userId: ann,
      courseId,
      now: NOW,
      log: (entry) => {
        logged.push(entry);
      },
    },
  );

async function sent() {
  const result = await launch();
  if (result.status !== 'issued') {
    throw new Error(`the launch was refused: ${result.reason}`);
  }
  const audience = COACH_CONTENT.contentUrl;
  return (await launchClaims(result.signedPacket, { keys: key.publicKeys, audience, now: NOW }))
    .ctx;
}

beforeAll(async () => {
  t = await openTestDb();
  ({ key } = await testLaunchKey());
});
afterAll(() => t.close());
beforeEach(async () => {
  logged = [];
  org = await seedOrganisation(t.db);
  ann = await seedPerson(t.db, org, { status: 'active' });
  courseId = await seedCourse(t.db, org, COACH_CONTENT);
  await t.db.insert(schema.enrolments).values({ organisationId: org, userId: ann, courseId });
});

describe('the records a launch sends', () => {
  it('are the learner’s own, each kind in its field, and never a meeting', async () => {
    await connect(org, ann, 'ann');
    await allow(RECORD_FIELDS);
    await agree();
    const ctx = await sent();
    expect(ctx.context).toEqual(EVERYTHING);
    expect(JSON.stringify(ctx)).not.toContain('meeting');
  });

  it('are left out until the admin allows them', async () => {
    await connect(org, ann, 'ann');
    await agree();
    expect((await sent()).context).toBeUndefined();
  });

  it('are left out until the learner agrees', async () => {
    await connect(org, ann, 'ann');
    await allow(RECORD_FIELDS);
    expect((await sent()).context).toBeUndefined();
  });

  it('are never another person’s, or another company’s', async () => {
    const ben = await seedPerson(t.db, org, { status: 'active' });
    await connect(org, ben, 'ben');
    await agree(ben);
    const other = await seedOrganisation(t.db);
    const cat = await seedPerson(t.db, other, { status: 'active' });
    await connect(other, cat, 'cat');
    await agree(cat, other);
    await allow(RECORD_FIELDS);
    await agree();
    expect((await sent()).context).toBeUndefined();

    await connect(org, ann, 'ann');
    expect((await sent()).context).toEqual(EVERYTHING);
  });

  it('are not sent, and nothing else is, on an internal-only install', async () => {
    await connect(org, ann, 'ann');
    await allow(RECORD_FIELDS);
    await agree();
    expect(await launch('internal-only')).toEqual({ status: 'refused', reason: 'internal-only' });
  });

  it('never stop the coach from opening when they cannot be read', async () => {
    await connect(org, ann, 'ann');
    await allow(['role', ...RECORD_FIELDS]);
    await agree();
    await t.db.execute(sql`alter table connector_records rename to records_away`);
    try {
      expect((await sent()).context).toBeUndefined();
    } finally {
      await t.db.execute(sql`alter table records_away rename to connector_records`);
    }
    expect(logged).toContainEqual(
      expect.objectContaining({ level: 'error', msg: 'context records failed', itemId: courseId }),
    );
    expect(JSON.stringify(logged)).not.toContain('ann ');
  });
});
