import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { recordAudit } from '../audit.js';
import { saveCalendarLink } from '../calendar-links.js';
import { recordConsent } from '../consents.js';
import * as schema from '../schema.js';
import { mappingSource } from '../sign-in-groups.js';
import { seedBadge } from './badge-seeds.js';
import { seedCompanyPolicy } from './company-policy-seeds.js';
import { seedReportEmail, seedSavedReport } from './saved-report-seeds.js';
import { launchCmi5, seedCmi5Package, textDocument } from './cmi5-seeds.js';
import { seedCommunityPost } from './community-seeds.js';
import { seedCourse } from './course-seeds.js';
import { joinUnit, seedRule } from './enrolment-rules.js';
import { seedAssignment, seedPath } from './learning-paths.js';
import { digest, secret, seedLtiTool } from './lti-seeds.js';
import { HANDED_IN_PDF, seedItem, seedModule, SESSION_ITEM } from './module-seeds.js';
import { seedConversation } from './message-seeds.js';
import { seedInbox } from './notification-seeds.js';
import { pollOf, seedAnsweredPoll } from './poll-seeds.js';
import { seedPriorLearning } from './prior-learning-seeds.js';
import { questionTry } from './question-seeds.js';
import { hashOf, launchScorm, seedScormPackage } from './scorm-seeds.js';
import { seedSessionDate, seedSignUp } from './session-seeds.js';
import { seedSkillPlan } from './skill-plan-seeds.js';
import { seedPerson, seedUnit, type TestDb } from './test-db.js';
import { seedWebhook } from './webhook-seeds.js';

interface Named {
  id: string;
  name: string;
  email: string;
}

export interface SeededPersonData {
  person: Named;
  /** The people around them: an admin who changed them, and an instructor who graded them. */
  others: Named[];
  /** What must never be in a file about anybody. */
  secrets: string[];
  scormAttemptId: string;
}

let counter = 0;
async function named(db: TestDb, organisationId: string, first: string): Promise<Named> {
  counter += 1;
  const name = `${first} Lastname${counter}`;
  const email = `${first.toLowerCase()}.${counter}@people.example.test`;
  const externalId = `account-of-${first}-${counter}`;
  const values = { displayName: name, email, externalId, status: 'active' } as const;
  return { id: await seedPerson(db, organisationId, values), name, email };
}

interface Around {
  organisationId: string;
  person: Named;
  admin: Named;
  mentor: Named;
}

/** A value of each kind. */
async function fillOwnFields(db: TestDb, place: { organisationId: string; userId: string }) {
  const { organisationId } = place;
  const add = async (kind: 'text' | 'number' | 'date' | 'choice', position: number) => {
    const name = `Own ${kind} ${counter}`;
    const [field] = await db
      .insert(schema.ownFields)
      .values({ organisationId, about: 'person', name, kind, position })
      .returning();
    return { ...place, fieldId: field.id, kind, isUnique: false };
  };
  const list = await add('choice', 3);
  const [option] = await db
    .insert(schema.ownFieldOptions)
    .values({ organisationId, fieldId: list.fieldId, name: 'Rye bread', position: 0 })
    .returning();
  await db.insert(schema.personFieldValues).values([
    { ...(await add('text', 0)), textValue: '4711' },
    { ...(await add('number', 1)), numberValue: 12.5 },
    { ...(await add('date', 2)), dateValue: '2026-12-28' },
    { ...list, optionId: option.id },
  ]);
}

async function fillWork(db: TestDb, place: { organisationId: string; userId: string }) {
  const displayName = `Head baker ${counter}`;
  const directManagerId = await seedPerson(db, place.organisationId, { displayName });
  await db
    .insert(schema.workDetails)
    .values({ ...place, directManagerId, startDate: '2024-03-01' });
}

async function placeInCompany(db: TestDb, { organisationId, person, admin }: Around) {
  const place = { organisationId, userId: person.id };
  const unit = await seedUnit(db, organisationId, { name: `Bakery ${counter}` });
  await joinUnit(db, place, unit);
  const [group] = await db
    .insert(schema.groups)
    .values({ organisationId, name: `Night shift ${counter}` })
    .returning();
  await db.insert(schema.groupMembers).values({ ...place, groupId: group.id });
  await db.insert(schema.roleAssignments).values([
    { ...place, role: 'manager', orgUnitId: unit },
    { ...place, role: 'author', source: mappingSource(randomUUID()) },
  ]);
  const [job] = await db
    .insert(schema.jobRoles)
    .values({ organisationId, name: `Baker ${counter}` })
    .returning();
  await db.insert(schema.learnerProfiles).values({ ...place, jobRoleId: job.id });
  const [skill] = await db
    .insert(schema.skills)
    .values({ organisationId, name: `Kneading ${counter}` })
    .returning();
  await db
    .insert(schema.learnerSkillLevels)
    .values({ ...place, skillId: skill.id, level: 3, source: 'manual' });
  await seedSkillPlan(db, { ...place, skillId: skill.id, reviewer: admin.id });
  await db.insert(schema.learnerActivity).values({ ...place, lastActiveAt: new Date() });
  await fillOwnFields(db, place);
  await seedPriorLearning(db, place);
  await seedBadge(db, place.organisationId, { heldBy: [place.userId] });
  await fillWork(db, place);
  await seedCompanyPolicy(db, place.organisationId, { acceptedBy: [place.userId] });
  const report = await seedSavedReport(db, place.organisationId, place.userId);
  await seedReportEmail(db, {
    organisationId: place.organisationId,
    userId: place.userId,
    reportId: report,
  });
  await recordConsent(db, { ...place, source: 'hr', granted: true, noticeVersion: 'v1' });
  const answer = { ...place, source: 'crm', granted: false, noticeVersion: 'v1' } as const;
  await recordConsent(db, { ...answer, actorId: admin.id });
  return { unit, group: group.id };
}

/** They were there on a date, and somebody else marked it. */
async function attend(db: TestDb, { organisationId, person, mentor }: Around) {
  const courseId = await seedCourse(db, organisationId, {
    ...{ title: `Ovens ${counter}`, hasModules: true },
    ...{ kind: null, contentUrl: null, completionRule: null },
  });
  const module = await seedModule(db, { organisationId, courseId });
  const itemId = await seedItem(db, module, 0, SESSION_ITEM);
  const [enrolment] = await db
    .insert(schema.enrolments)
    .values({ organisationId, userId: person.id, courseId })
    .returning();
  const dateId = await seedSessionDate(db, { organisationId, itemId, leader: mentor.name });
  const on = { organisationId, enrolmentId: enrolment.id, itemId, dateId };
  await seedSignUp(db, { ...on, mark: 'present', markedAt: new Date(), markedBy: mentor.id });
}

/** A course they asked for and do not have. */
async function askForCourse(db: TestDb, { organisationId, person }: Around) {
  const courseId = await seedCourse(db, organisationId, { title: `Asked for ${counter}` });
  await db
    .insert(schema.courseCatalogSettings)
    .values({ courseId, organisationId, enabled: true, askFirst: true });
  await db
    .insert(schema.courseRequests)
    .values({ organisationId, userId: person.id, courseId, waitingSince: new Date() });
}

/** What they wrote for everybody, with an address of somebody else in it, and what they deleted. */
async function writeInCommunity(db: TestDb, { organisationId, person, mentor }: Around) {
  const authorId = person.id;
  await seedCommunityPost(db, organisationId, {
    authorId,
    title: 'Who has a good recipe?',
    body: `I also asked ${mentor.email}`,
  });
  const gone = { title: null, body: null, deletedAt: new Date() };
  await seedCommunityPost(db, organisationId, { authorId, ...gone });
  const postId = await seedCommunityPost(db, organisationId, { authorId: mentor.id });
  await db.insert(schema.communityReports).values({ organisationId, postId, reporterId: authorId });
}

/** What they wrote, with an address of somebody else in it, and what they were sent. */
async function writeMessages(db: TestDb, { organisationId, person, mentor }: Around) {
  await seedConversation(db, organisationId, [
    [person.id, mentor.id, `Is the oven free? I also asked ${mentor.email}`],
    [mentor.id, person.id, `Yes. ${mentor.name}`],
  ]);
  await db.insert(schema.messageOptOuts).values({ organisationId, userId: person.id });
}

/** The person reviewed the work of the other one, and the other one theirs. */
async function reviewEachOther(
  db: TestDb,
  {
    organisationId,
    courseId,
    attemptId,
    handInId,
  }: Record<'organisationId' | 'courseId' | 'attemptId' | 'handInId', string>,
  other: { id: string; name: string },
): Promise<void> {
  const [{ id: enrolmentId }] = await db
    .insert(schema.enrolments)
    .values({ organisationId, userId: other.id, courseId })
    .returning();
  const [theirs] = await db
    .insert(schema.attempts)
    .values({ organisationId, enrolmentId })
    .returning();
  const work = { id: randomUUID(), organisationId, attemptId: theirs.id, number: 1 } as const;
  await db.insert(schema.handIns).values({ ...work, format: 'text', body: `By ${other.name}` });
  const said = (words: string) => ({
    organisationId,
    answers: [{ question: 'What is good?', words }],
    sentAt: new Date(),
  });
  await db.insert(schema.peerReviews).values([
    { ...said('What I wrote'), handInId: work.id, reviewerAttemptId: attemptId },
    { ...said('What I was told'), handInId, reviewerAttemptId: theirs.id },
  ]);
}

async function giveCourses(
  db: TestDb,
  { organisationId, person, admin, mentor }: Around,
  groupId: string,
) {
  const place = { organisationId, userId: person.id };
  const courseId = await seedCourse(db, organisationId, { title: `Bread <b>${counter}</b>` });
  await db.insert(schema.learningEvents).values({ ...place, courseId, kind: 'started' });
  const rule = await seedRule(db, organisationId, courseId, { kind: 'group', groupId });
  // Since when a rule is for somebody is only kept for a rule with a due date.
  await db
    .update(schema.enrolmentRules)
    .set({ dueDays: 30 })
    .where(eq(schema.enrolmentRules.id, rule));
  await db.insert(schema.activeCourses).values({ ...place, courseId });
  // What it tells and the key can name others, so only its kind, course and times are given.
  await db
    .insert(schema.mailQueue)
    .values({ ...place, courseId, kind: 'news', key: `req-of-the-admin ${counter}` });
  await seedWebhook(db, organisationId, { userId: person.id, courseId });
  const path = await seedPath(db, organisationId, [courseId]);
  await seedAssignment(db, organisationId, path, { kind: 'person', userId: person.id });
  const [enrolment] = await db
    .select()
    .from(schema.enrolments)
    .where(and(eq(schema.enrolments.userId, person.id), eq(schema.enrolments.courseId, courseId)));
  await db
    .insert(schema.surveyAsked)
    .values({ organisationId, enrolmentId: enrolment.id, outcome: 'sent' });
  const [award] = await db
    .insert(schema.courseCertificates)
    .values({
      organisationId,
      enrolmentId: enrolment.id,
      completedAt: new Date('2026-12-08T09:00:00Z'),
      completedOn: '2026-12-08',
      company: 'Northwind',
      course: 'Listening and feedback',
      recipient: person.name,
      issuedAt: new Date(),
    })
    .returning();
  await db
    .insert(schema.courseRenewals)
    .values({ organisationId, enrolmentId: enrolment.id, certificateId: award.id });
  await db.insert(schema.learnerNotes).values({
    ...place,
    id: randomUUID(),
    courseId,
    text: 'Ask about the rye oven',
    atSeconds: 83,
  });
  await db.insert(schema.surveyAnswers).values([
    {
      ...place,
      courseId,
      shown: true,
      answeredAt: new Date(),
      answers: { note: { text: person.name } },
    },
    { organisationId, courseId, shown: true, answers: { note: { text: 'Anonymous feedback' } } },
  ]);
  await db.insert(schema.courseTerms).values({
    ...{ id: randomUUID(), organisationId, courseId, suggestedBy: person.id },
    ...{ term: 'Proofing', meaning: 'Letting the dough rise.' },
    state: 'waiting',
  });
  await seedAnsweredPoll(db, place, pollOf({ withNames: true }));
  await seedAnsweredPoll(db, place, pollOf({ question: 'Anonymous poll' }));
  const [attempt] = await db
    .insert(schema.attempts)
    .values({ organisationId, enrolmentId: enrolment.id, progress: 0.5, state: { position: 12 } })
    .returning();
  await db.insert(schema.launchResults).values({
    launchId: randomUUID(),
    organisationId,
    attemptId: attempt.id,
    score: 0.8,
    coachNote: { score: 0.8, skills: [{ name: 'Listening', score: 0.9 }] },
  });
  await db.insert(schema.questionTries).values(questionTry(organisationId, attempt.id));
  await db.insert(schema.collectionEntries).values({
    id: randomUUID(),
    organisationId,
    attemptId: attempt.id,
    answers: [{ fieldId: randomUUID(), label: 'Word', value: `The word of ${person.name}` }],
    approvedAt: new Date(),
  });
  const [divided] = await db
    .insert(schema.courses)
    .values({ organisationId, title: 'Course of lessons' })
    .returning();
  const module = await seedModule(db, { organisationId, courseId: divided.id });
  await db.insert(schema.lessonMarks).values({
    organisationId,
    enrolmentId: enrolment.id,
    itemId: await seedItem(db, module),
    reason: 'Not for the learner',
    markedBy: admin.id,
  });
  const handInId = randomUUID();
  await db.insert(schema.handIns).values({
    id: handInId,
    organisationId,
    attemptId: attempt.id,
    number: 1,
    format: 'text',
    body: `The plan of ${person.name}`,
    decision: 'accept',
    comment: 'A clear plan.',
    score: 90,
    reviewedAt: new Date(),
    reviewedBy: mentor.id,
  });
  await db.insert(schema.gradeCorrections).values({
    organisationId,
    attemptId: attempt.id,
    number: 1,
    score: 95,
    reason: `Asked by ${mentor.name}`,
    correctedBy: mentor.id,
  });
  await db.insert(schema.handInFiles).values({
    ...{ id: randomUUID(), organisationId, attemptId: attempt.id, handInId },
    name: 'Plan.pdf',
    contentType: 'application/pdf',
    bytes: HANDED_IN_PDF,
  });
  await reviewEachOther(db, { organisationId, courseId, attemptId: attempt.id, handInId }, mentor);
  return { courseId, attemptId: attempt.id };
}

type Attempted = Awaited<ReturnType<typeof giveCourses>>;

/** A group of the course itself, which is not one of the company's. */
async function joinCourseGroup(db: TestDb, around: Around, courseId: string) {
  const place = { organisationId: around.organisationId, courseId };
  const [group] = await db
    .insert(schema.courseGroups)
    .values({ ...place, name: `Morning class ${counter}` })
    .returning();
  await db
    .insert(schema.courseGroupMembers)
    .values({ ...place, groupId: group.id, userId: around.person.id });
}

async function openTools(db: TestDb, around: Around, { courseId, attemptId }: Attempted) {
  const { organisationId, person, admin, mentor } = around;
  const place = { organisationId, userId: person.id };
  const { id: toolId } = await seedLtiTool(db, organisationId);
  await db.insert(schema.ltiSubjects).values({ ...place, toolId });
  const [line] = await db
    .insert(schema.ltiLineItems)
    .values({ organisationId, toolId, courseId })
    .returning();
  const score = {
    organisationId,
    lineItemId: line.id,
    attemptId,
    comment: `Well done. ${mentor.name}`,
    activityProgress: 'Completed',
    gradingProgress: 'FullyGraded',
    scoreGiven: 7,
    scoreMaximum: 10,
    scoredAt: new Date(),
  };
  await db.insert(schema.ltiResults).values({ ...score, userId: person.id });
  await db.insert(schema.ltiEarlierResults).values({ ...score, updatedAt: new Date() });
  const sealedKey = `sealed-${secret()}`;
  const [connection] = await db
    .insert(schema.connectorConnections)
    .values({ ...place, provider: 'google_drive', sealedKey, sealedWith: 'k1' })
    .returning();
  await db.insert(schema.connectorRecords).values({
    connectionId: connection.id,
    organisationId,
    kind: 'doc',
    externalId: '1',
    title: `Notes about ${mentor.name}`,
    allowedPrincipals: [`email:${mentor.email}`],
  });
  const tokenHash = digest(secret());
  await db.insert(schema.personInvites).values({
    ...place,
    tokenHash,
    invitedBy: admin.id,
    expiresAt: new Date(),
  });
  return [sealedKey, tokenHash, ...(await followDueDates(db, around))];
}

/** A link for their calendar app: the key itself, and what is kept of it. */
async function followDueDates(db: TestDb, { organisationId, person }: Around) {
  const key = secret();
  const keyHash = digest(key);
  const self = { id: person.id, organisationId, requestId: null };
  await saveCalendarLink(db, self, { keyHash, replaces: null });
  return [key, keyHash];
}

async function enrolled(db: TestDb, { organisationId, person }: Around, title: string) {
  const courseId = await seedCourse(db, organisationId, { title });
  await db.insert(schema.enrolments).values({ organisationId, userId: person.id, courseId });
  return { id: '', organisationId, userId: person.id, courseId };
}

/** What a statement can say of other people, in every place xAPI has for one. */
const statementBy = ({ person, mentor }: Around) => ({
  actor: {
    objectType: 'Agent',
    account: { homePage: 'https://lms.example.test', name: person.id },
  },
  verb: { id: 'http://adlnet.gov/expapi/verbs/answered', display: { en: 'answered' } },
  object: {
    id: 'https://lms.example.test/xapi/oven',
    definition: { name: { en: 'Oven <script>alert(1)</script>' } },
  },
  result: { score: { scaled: 0.7 }, response: `I asked ${mentor.email}, or write ${person.email}` },
  context: {
    instructor: { name: mentor.name, mbox: `mailto:${mentor.email}` },
    team: { objectType: 'Group', member: [{ name: mentor.name, account: { name: mentor.id } }] },
  },
  authority: { objectType: 'Agent', name: mentor.name },
  timestamp: '2026-12-01T10:00:00Z',
});

async function playPackages(db: TestDb, around: Around) {
  const { organisationId, person, mentor } = around;
  const played = await enrolled(db, around, `Ovens ${counter}`);
  await seedScormPackage(db, organisationId, played.courseId);
  const scorm = await launchScorm(db, played);
  const token = secret();
  const live = {
    suspendData: `at https://play.example.test/scorm/play/${token}/a.html, ${mentor.email}`,
    comments: 'I like \u0000 ovens',
  };
  await db
    .update(schema.scormAttempts)
    .set({ live, scoreRaw: 70 })
    .where(eq(schema.scormAttempts.attemptId, scorm.attemptId));
  const told = await enrolled(db, around, `Yeast ${counter}`);
  await seedCmi5Package(db, organisationId, told.courseId);
  const cmi5 = await launchCmi5(db, told);
  await db.insert(schema.xapiStatements).values({
    organisationId,
    id: randomUUID(),
    registrationId: cmi5.registrationId,
    statement: statementBy(around),
    storedAt: new Date(),
  });
  const owner = { userId: person.id, registrationId: cmi5.registrationId };
  const picture = { content: Buffer.from([0, 1, 2]), contentType: 'image/png', etag: 'x' };
  // UTF-16 without the two bytes that say so: only its type does.
  const wide = Buffer.from(`note for ${mentor.email} by ${person.email}`, 'utf16le');
  const little = { content: wide, contentType: 'text/plain;charset=utf-16le', etag: 'x' };
  const big = {
    content: Buffer.from(wide).swap16(),
    contentType: 'text/plain; charset=UTF-16BE',
    etag: 'x',
  };
  await db.insert(schema.xapiDocuments).values([
    { ...owner, documentId: 'little', ...little },
    { ...owner, documentId: 'big', ...big },
    { ...owner, documentId: 'bookmark', ...textDocument(`page 4, ask ${mentor.email}`) },
    { ...owner, documentId: 'drawing', ...picture },
  ]);
  const secrets = [token, scorm.tokenHash, cmi5.tokenHash, cmi5.grantId, hashOf(cmi5.grantId)];
  return { scormAttemptId: scorm.attemptId, secrets };
}

/**
 * A person of the company with something in every table that is given in the file of their data,
 * and other people's names, emails and ids in every place such rows can have them.
 */
export async function seedPersonData(
  db: TestDb,
  organisationId: string,
): Promise<SeededPersonData> {
  const person = await named(db, organisationId, 'Paula');
  const admin = await named(db, organisationId, 'Vera');
  const mentor = await named(db, organisationId, 'Otto');
  const around = { organisationId, person, admin, mentor };
  const { unit, group } = await placeInCompany(db, around);
  const attempted = await giveCourses(db, around, group);
  await attend(db, around);
  await writeInCommunity(db, around);
  await askForCourse(db, around);
  await joinCourseGroup(db, around, attempted.courseId);
  await seedInbox(db, organisationId, person.id, attempted.courseId);
  await writeMessages(db, around);
  const opened = await openTools(db, around, attempted);
  const { scormAttemptId, secrets } = await playPackages(db, around);
  const by = { id: admin.id, organisationId, requestId: 'req-of-the-admin' };
  const targetId = person.id;
  await db.transaction((tx) =>
    recordAudit(tx, by, [
      { action: 'person.created', targetId, details: {} },
      { action: 'enrolment.added', targetId, details: { courseId: attempted.courseId } },
      { action: 'group.person_added', targetId, details: { groupId: group } },
      { action: 'unit.member_added', targetId, details: { unitId: unit } },
    ]),
  );
  // What the person did to somebody else is about that one.
  await db.transaction((tx) =>
    recordAudit(
      tx,
      { ...by, id: person.id },
      { action: 'person.updated', targetId: mentor.id, details: { changed: ['email'] } },
    ),
  );
  const accounts = await db
    .select({ externalId: schema.users.externalId })
    .from(schema.users)
    .where(eq(schema.users.organisationId, organisationId));
  const signIns = accounts.flatMap(({ externalId }) => externalId ?? []);
  return {
    person,
    others: [admin, mentor],
    secrets: [...opened, ...secrets, ...signIns, 'req-of-the-admin', 'Not for the learner'],
    scormAttemptId,
  };
}
