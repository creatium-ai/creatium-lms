import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { launchCourse } from '../courses/launch.js';
import { openLtiLaunch, spendLtiStart } from '../lti/launches.js';
import { type LtiToolValues } from '../lti/tools.js';
import { type PeoplePolicy } from '../people/types.js';
import * as schema from '../schema.js';
import { seedCourse } from './course-seeds.js';
import { seedPerson, type TestDb } from './test-db.js';

const { enrolments, ltiTools } = schema;

/** Only an IT admin may manage LTI, as `platform.manage` gives. */
export const ltiPolicy: PeoplePolicy = {
  mayAct: (roles) => roles.includes('it_admin'),
  mayManage: () => true,
  mayAssign: () => true,
  canManageRoles: () => false,
  protectedRole: 'it_admin',
  keptRoles: ['it_admin'],
};

export const TOOL_VALUES: LtiToolValues = {
  name: 'Practice coach',
  loginUrl: 'https://tool.example.test/login',
  redirectUris: ['https://tool.example.test/launch'],
  jwksUrl: 'https://tool.example.test/jwks',
  publicJwk: null,
  targetLinkUri: 'https://tool.example.test/launch',
  custom: {},
  allowedFields: [],
};

export const digest = (secret: string): string => createHash('sha256').update(secret).digest('hex');
export const secret = (): string => randomBytes(32).toString('base64url');

export async function seedLtiTool(
  db: TestDb,
  organisationId: string,
  values: Partial<LtiToolValues> = {},
): Promise<typeof ltiTools.$inferSelect> {
  const [tool] = await db
    .insert(ltiTools)
    .values({ ...TOOL_VALUES, ...values, organisationId })
    .returning();
  return tool;
}

export interface LtiLearner {
  organisationId: string;
  userId: string;
  courseId: string;
  toolId: string;
  enrolmentId: string;
}

/** An active person enrolled in a published course that launches a new tool. */
export async function seedLtiLearner(
  db: TestDb,
  organisationId: string,
  tool: Partial<LtiToolValues> = {},
): Promise<LtiLearner> {
  const { id: toolId } = await seedLtiTool(db, organisationId, tool);
  const courseId = await seedCourse(db, organisationId, {
    kind: 'lti',
    ltiToolId: toolId,
    contentUrl: 'https://tool.example.test/launch?activity=1',
    completionRule: 'tool_reports',
  });
  const userId = await seedPerson(db, organisationId, {
    status: 'active',
    displayName: 'Ada Lane',
    email: `ada-${crypto.randomUUID()}@example.test`,
  });
  const [enrolment] = await db
    .insert(enrolments)
    .values({ organisationId, userId, courseId })
    .returning();
  return { organisationId, userId, courseId, toolId, enrolmentId: enrolment.id };
}

/** Launches the course and opens and starts an LTI launch, as the browser would. */
export async function startedLaunch(db: TestDb, learner: LtiLearner) {
  const launched = await launchCourse(db, learner);
  if (launched.status !== 'launched') {
    throw new Error(`the course did not launch: ${launched.status}`);
  }
  const start = secret();
  const bind = secret();
  const opened = await openLtiLaunch(db, {
    ...learner,
    attemptId: launched.attempt.id,
    startHash: digest(start),
  });
  await spendLtiStart(db, opened.launchId, digest(start), digest(bind));
  return { ...opened, attemptId: launched.attempt.id, bind };
}

export const toolRow = async (db: TestDb, id: string) =>
  (await db.select().from(ltiTools).where(eq(ltiTools.id, id)))[0];

export const OTHER_LMS = {
  issuer: 'https://campus.example.org',
  clientId: 'our-client',
  deploymentId: 'deployment-1',
  authenticationUrl: 'https://campus.example.org/auth',
  tokenUrl: 'https://campus.example.org/token',
  jwksUrl: 'https://campus.example.org/jwks',
} as const;

/** A key that has the form of a sealed one and opens with nothing. */
export const ltiKey = () => ({
  kid: randomUUID(),
  publicJwk: { kty: 'RSA' },
  sealedPrivateKey: `v1.${secret()}`,
});

/** A course shared with another LMS, and somebody who came from there. */
export async function seedLtiSharedCourse(
  db: TestDb,
  { userId, ...course }: { organisationId: string; courseId: string; userId: string },
): Promise<string> {
  const { organisationId } = course;
  const [{ id }] = await db
    .insert(schema.ltiSharedCourses)
    .values({ ...course, ...OTHER_LMS, ...ltiKey(), name: 'Campus' })
    .returning();
  const theirs = { organisationId, sharedCourseId: id, userId };
  await db
    .insert(schema.ltiSharedPeople)
    .values({ ...theirs, issuer: OTHER_LMS.issuer, subject: secret() });
  await db.insert(schema.ltiSharedVisits).values({
    ...theirs,
    stateHash: digest(secret()),
    nonceHash: digest(secret()),
    browserHash: digest(secret()),
    tokenHash: digest(secret()),
    expiresAt: new Date(Date.now() + 60_000),
  });
  return id;
}

/** One row in every LTI table of an organisation: a launch, a score, a token and a subject. */
export async function seedEveryLtiTable(db: TestDb, organisationId: string): Promise<string> {
  const { toolId, userId, courseId, enrolmentId } = await seedLtiLearner(db, organisationId);
  const soon = new Date(Date.now() + 60_000);
  const ids = { organisationId, toolId };
  const [attempt] = await db
    .insert(schema.attempts)
    .values({ organisationId, enrolmentId })
    .returning();
  await db.insert(schema.ltiAddons).values({
    ...ids,
    domain: 'tool.example.test',
    hosts: ['tool.example.test'],
    maker: 'A maker of tools',
    asked: { fields: [], roster: 'off', events: [] },
  });
  await db.insert(schema.ltiChoices).values({
    ...ids,
    userId,
    startHash: digest(secret()),
    targetLinkUri: TOOL_VALUES.targetLinkUri,
    expiresAt: soon,
  });
  await db.insert(schema.ltiLaunches).values({
    ...ids,
    userId,
    courseId,
    attemptId: attempt.id,
    startHash: digest(secret()),
    expiresAt: soon,
  });
  await db.insert(schema.ltiSubjects).values({ ...ids, userId });
  await db
    .insert(schema.ltiAccessTokens)
    .values({ ...ids, tokenHash: digest(secret()), scopes: [], expiresAt: soon });
  const [lineItem] = await db
    .insert(schema.ltiLineItems)
    .values({ ...ids, courseId })
    .returning();
  const score = {
    organisationId,
    lineItemId: lineItem.id,
    attemptId: attempt.id,
    activityProgress: 'Started',
    gradingProgress: 'NotReady',
    scoredAt: new Date(),
  };
  await db.insert(schema.ltiResults).values({ ...score, userId });
  await db.insert(schema.ltiEarlierResults).values({ ...score, updatedAt: new Date() });
  await seedLtiSharedCourse(db, { organisationId, courseId, userId });
  return toolId;
}
