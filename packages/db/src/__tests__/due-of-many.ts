import { randomUUID } from 'node:crypto';
import { asc, eq } from 'drizzle-orm';
import { changeRuleDue } from '../enrolment-rules/index.js';
import { changeAssignmentDue, type DueValues } from '../learning-paths/index.js';
import { auditEvents, enrolmentRules, learningPathAssignments as a } from '../schema.js';
import { seedCourse, unnamed } from './course-seeds.js';
import { dropRule, seedRule } from './enrolment-rules.js';
import { dropAssignment, seedAssignment, seedPath } from './learning-paths.js';
import { type TestDb } from './test-db.js';

/** One due date for many people, without what it was given to. */
export interface DueOfMany {
  organisationId: string;
  id: string;
  /** The course of a rule, the path of an assignment. */
  of: string;
}

interface Sent {
  due: DueValues;
  dueWas?: DueValues;
}

interface Kind {
  give: (db: TestDb, organisationId: string) => Promise<DueOfMany>;
  drop: (db: TestDb, given: DueOfMany) => Promise<void>;
  change: (db: TestDb, given: DueOfMany, sent: Sent) => Promise<string>;
  now: (db: TestDb, given: DueOfMany) => Promise<DueValues>;
}

const EVERYONE = { kind: 'organisation' } as const;

const dueIn = ({ dueAt, dueDays }: { dueAt: Date | null; dueDays: number | null }): DueValues => {
  if (dueAt) {
    return { kind: 'fixed', at: dueAt.toISOString() };
  }
  return dueDays === null ? { kind: 'none' } : { kind: 'relative', days: dueDays };
};

const RULE: Kind = {
  give: async (db, organisationId) => {
    const of = await seedCourse(db, organisationId);
    return { organisationId, of, id: await seedRule(db, organisationId, of, EVERYONE) };
  },
  drop: (db, { id }) => dropRule(db, id),
  change: async (db, { organisationId, id: ruleId, of: courseId }, sent) =>
    (await changeRuleDue(db, unnamed(organisationId), { courseId, ruleId, ...sent })).status,
  now: async (db, { id }) =>
    dueIn((await db.select().from(enrolmentRules).where(eq(enrolmentRules.id, id)))[0]),
};

const ASSIGNMENT: Kind = {
  give: async (db, organisationId) => {
    const of = await seedPath(db, organisationId, [], randomUUID());
    return { organisationId, of, id: await seedAssignment(db, organisationId, of, EVERYONE) };
  },
  drop: (db, { id }) => dropAssignment(db, id),
  change: async (db, { organisationId, id: assignmentId, of: pathId }, sent) =>
    (await changeAssignmentDue(db, unnamed(organisationId), { pathId, assignmentId, ...sent }))
      .status,
  now: async (db, { id }) => dueIn((await db.select().from(a).where(eq(a.id, id)))[0]),
};

export const DUE_OF_MANY = [
  ['a group or team that has a course', RULE],
  ['those a learning path is given to', ASSIGNMENT],
] as const;

export async function recordedIn(db: TestDb, organisationId: string): Promise<string[]> {
  const rows = await db
    .select({ action: auditEvents.action })
    .from(auditEvents)
    .where(eq(auditEvents.organisationId, organisationId))
    .orderBy(asc(auditEvents.createdAt));
  return rows.map(({ action }) => action);
}
