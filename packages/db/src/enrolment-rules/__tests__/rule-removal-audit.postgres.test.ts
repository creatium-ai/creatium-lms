import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import * as schema from '../../schema.js';
import { recordRulesGone } from '../after-course.js';

const url = process.env.TEST_POSTGRES_URL;
const { auditEvents, organisations, users } = schema;
let real: RealPostgres;

beforeAll(async () => {
  if (url) {
    real = await openRealPostgres(url, 'rule_audit_batch');
  }
});
afterAll(() => real?.close());

it.runIf(process.env.CI)('has PostgreSQL available in CI', () => expect(url).toBeTruthy());

it.skipIf(!url).each([
  [0, 0],
  [1, 1],
  [1_001, 2],
])('records %i removed rules using %i inserts', async (count, expectedInserts) => {
  const [{ id: organisationId }] = await real.db
    .insert(organisations)
    .values({ name: `Rule audit ${count}` })
    .returning({ id: organisations.id });
  const [{ id }] = await real.db
    .insert(users)
    .values({ organisationId, email: 'admin@example.test' })
    .returning({ id: users.id });
  const requestId = crypto.randomUUID();
  const actor = { id, organisationId, requestId };
  const afterCourseId = crypto.randomUUID();
  const rules = Array.from({ length: count }, () => ({
    id: crypto.randomUUID(),
    given: crypto.randomUUID(),
  }));
  let inserts = 0;
  const logger = {
    logQuery: (query: string) => {
      if (query.startsWith('insert into "audit_events"')) {
        inserts += 1;
      }
    },
  };
  const db = drizzle(real.pool, { schema, logger });
  await db.transaction((tx) => recordRulesGone(tx, actor, afterCourseId, rules));

  const rows = await real.db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.organisationId, organisationId));
  expect(rows).toHaveLength(count);
  const byTarget = new Map(rows.map((row) => [row.targetId, row]));
  for (const { id: ruleId, given } of rules) {
    expect(byTarget.get(given)).toMatchObject({
      organisationId,
      actorId: id,
      actorType: 'person',
      requestId,
      action: 'enrolment_rule.deleted',
      targetType: 'course',
      details: { ruleId, kind: 'course', afterCourseId },
    });
  }
  expect(inserts).toBe(expectedInserts);
});
