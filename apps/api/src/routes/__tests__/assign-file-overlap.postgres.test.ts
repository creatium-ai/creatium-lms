import {
  AssignFileCheckResponse,
  AssignFileResponse,
  endOfDay,
  ErrorBody,
  IMPORT_CHANGED_SINCE,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse, seedPerson } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { meetAt, openRealWorld, POSTGRES_URL, type RealWorld } from '../../__tests__/at-once.js';
import type { Actor } from '../../__tests__/world.js';

const PATH = '/enrolments/spreadsheet';
const ANA = 'ana@example.test';
const BEN = 'ben@example.test';
const DAY_MS = 24 * 60 * 60 * 1000;
const dayFromNow = (days: number) =>
  new Date(Date.now() + days * DAY_MS).toISOString().slice(0, 10);
const csv = (...lines: string[]) => Buffer.from(['email,course,due date', ...lines].join('\n'));
const send = (admin: Actor, path: string, file: Buffer) =>
  admin.upload(path, file, 'text/csv', 'post');

async function reviewed(admin: Actor, file: Buffer) {
  const check = await send(admin, `${PATH}/check`, file);
  expect(check.status).toBe(200);
  const { seen, counts } = AssignFileCheckResponse.parse(check.body);
  expect(counts.new).toBe(2);
  expect(seen).toBeTruthy();
  return () => send(admin, `${PATH}?${new URLSearchParams({ seen: seen ?? '' })}`, file);
}

async function coursesAndLearners(world: RealWorld, organisationId: string) {
  const { db } = world;
  await db.insert(schema.courseEmailSettings).values({ organisationId });
  const [ana, fire, water] = await Promise.all([
    seedPerson(db, organisationId, { email: ANA, status: 'active' }),
    seedCourse(db, organisationId, { title: 'Fire' }),
    seedCourse(db, organisationId, { title: 'Water' }),
  ]);
  await seedPerson(db, organisationId, { email: BEN, status: 'active' });
  return { ana, fire, water };
}

it.runIf(process.env.CI)('has PostgreSQL available in CI', () => {
  expect(POSTGRES_URL).toBeTruthy();
});

describe.skipIf(!POSTGRES_URL)('concurrent spreadsheet saves', { timeout: 60_000 }, () => {
  let world: RealWorld;
  beforeAll(async () => {
    world = await openRealWorld('spreadsheet_overlap');
  });
  afterAll(() => world?.close());

  it.each([
    { case: 'identical checks are applied once', different: false },
    { case: 'a stale overlapping file is rejected in full', different: true },
  ])('$case', async ({ different }) => {
    const [firstAdmin, secondAdmin] = await world.twoAdmins();
    const { organisationId } = firstAdmin;
    const { ana, fire, water } = await coursesAndLearners(world, organisationId);
    const early = dayFromNow(10);
    const later = dayFromNow(20);
    const first = csv(`${ANA},Fire,${early}`, `${ANA},Water`);
    const second = different ? csv(`${ANA},Fire,${later}`, `${BEN},Water`) : first;
    const sends = await Promise.all([reviewed(firstAdmin, first), reviewed(secondAdmin, second)]);
    const [winner, repeat] = await meetAt(world.real, 'enrolments', sends);

    expect(winner?.status).toBe(200);
    expect(AssignFileResponse.parse(winner?.body)).toMatchObject({ assigned: 2, existing: 0 });
    if (different) {
      expect(repeat?.status).toBe(409);
      expect(ErrorBody.parse(repeat?.body).error).toMatchObject({
        code: 'conflict',
        details: [{ path: IMPORT_CHANGED_SINCE }],
      });
    } else {
      expect(repeat?.status).toBe(200);
      expect(AssignFileResponse.parse(repeat?.body)).toMatchObject({ assigned: 0, existing: 2 });
    }

    const { auditEvents, enrolments, mailQueue } = schema;
    const enrolled = await world.db
      .select({ userId: enrolments.userId, courseId: enrolments.courseId, dueAt: enrolments.dueAt })
      .from(enrolments)
      .where(eq(enrolments.organisationId, organisationId));
    expect(enrolled).toHaveLength(2);
    expect(enrolled).toEqual(
      expect.arrayContaining([
        { userId: ana, courseId: fire, dueAt: new Date(endOfDay(early)) },
        { userId: ana, courseId: water, dueAt: null },
      ]),
    );
    const audit = await world.db
      .select({ action: auditEvents.action, actorId: auditEvents.actorId })
      .from(auditEvents)
      .where(eq(auditEvents.organisationId, organisationId));
    expect(audit.filter(({ action }) => action === 'enrolment.added')).toEqual(
      Array(2).fill({ action: 'enrolment.added', actorId: firstAdmin.id }),
    );
    const queued = await world.db
      .select({ userId: mailQueue.userId, courseId: mailQueue.courseId })
      .from(mailQueue)
      .where(eq(mailQueue.organisationId, organisationId));
    expect(queued).toHaveLength(2);
    expect(queued).toEqual(
      expect.arrayContaining([
        { userId: ana, courseId: fire },
        { userId: ana, courseId: water },
      ]),
    );
  });
});
