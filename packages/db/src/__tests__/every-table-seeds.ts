import { createHash, randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { recordAudit } from '../audit.js';
import { recordConsent } from '../consents.js';
import { type PeoplePolicy } from '../people/index.js';
import * as schema from '../schema.js';
import { createScimToken } from '../scim-tokens.js';
import { seedCalendarEvent } from './calendar-event-seeds.js';
import { seedBadge } from './badge-seeds.js';
import { seedCompanyPolicy } from './company-policy-seeds.js';
import { seedReportEmail, seedSavedReport } from './saved-report-seeds.js';
import { launchCmi5, seedCmi5Package } from './cmi5-seeds.js';
import { seedCommunity } from './community-seeds.js';
import { seedCourseBackup } from './course-backup-seeds.js';
import { LINK_CONTENT, seedEnrolment } from './course-seeds.js';
import { FILE_ITEM, seedLessonFile } from './file-seeds.js';
import { seedEveryLtiTable } from './lti-seeds.js';
import { seedConversation, turnMessagesOn } from './message-seeds.js';
import {
  collectionItem,
  LINK_ITEM,
  seedEntry,
  seedHandIn,
  seedItem,
  seedModule,
  SESSION_ITEM,
  toolItem,
} from './module-seeds.js';
import { seedInbox } from './notification-seeds.js';
import { PAGE_ITEM, pageDoc, seedPage } from './page-seeds.js';
import { peerItem, seedPeerReview } from './peer-review-seeds.js';
import { pollOf, seedAnsweredPoll } from './poll-seeds.js';
import { seedPriorLearning } from './prior-learning-seeds.js';
import { QUESTION, questionTry } from './question-seeds.js';
import { launchScorm, seedScormPackage } from './scorm-seeds.js';
import { seedSessionDate, seedSignUp } from './session-seeds.js';
import { seedSkillPlan } from './skill-plan-seeds.js';
import { seedOrganisation, seedPerson, seedUnit, type TestDb } from './test-db.js';
import { seedWebhook } from './webhook-seeds.js';
import { fileItem, READY, seedCaptions, seedFileEnrolment, seedVideo } from './video-seeds.js';

// The people functions take their rules from the API; any rule will do to make one change.
export const anyone: PeoplePolicy = {
  mayAct: () => true,
  mayManage: () => true,
  mayAssign: () => true,
  canManageRoles: () => true,
  protectedRole: 'it_admin',
  keptRoles: ['it_admin'],
};
// Worked out here: a stored token is only ever the digest of a secret nobody keeps.
export const tokenFor = (label: string) => ({
  id: randomUUID(),
  tokenHash: createHash('sha256').update(label).digest('hex'),
  label,
});

const JOIN_CODE = {
  joinCode: 'ABCD2345',
  joinCodeUntil: new Date('2999-01-14T23:59:59Z'),
  joinCodeListed: false,
};

// Someone watching an uploaded file: a course that plays it, and an address it loads from.
async function someoneWatching(db: TestDb, org: string): Promise<void> {
  const { id: enrolmentId, videoId } = await seedFileEnrolment(db, org);
  const [attempt] = await db
    .insert(schema.attempts)
    .values({ organisationId: org, enrolmentId })
    .returning();
  await db.insert(schema.videoPlaybackGrants).values({
    organisationId: org,
    attemptId: attempt.id,
    videoId,
    tokenHash: tokenFor(`playing ${org}`).tokenHash,
    expiresAt: new Date(Date.now() + 60_000),
  });
  await seedCaptions(db, org, videoId);
}

async function seedWiki(db: TestDb, organisationId: string, courseId: string) {
  const { pageId } = await seedPage(db, organisationId, 'What the authors know');
  await db.insert(schema.courseWikis).values({ organisationId, courseId, pageId });
}

async function seedCoursePicture(db: TestDb, organisationId: string, courseId: string) {
  const version = randomUUID();
  await db.insert(schema.coursePictures).values({
    organisationId,
    courseId,
    version,
    contentType: 'image/png',
    bytes: Buffer.from('x'),
  });
  await db
    .update(schema.courses)
    .set({ coverVersion: version })
    .where(eq(schema.courses.id, courseId));
  await db.insert(schema.coursePictureSettings).values({ organisationId });
  await db.insert(schema.madePictures).values({ organisationId, courseId, endsAt: new Date() });
}

async function seedCertificate(db: TestDb, enrolment: typeof schema.enrolments.$inferSelect) {
  const { id: enrolmentId, organisationId, courseId } = enrolment;
  await db
    .insert(schema.courseCertificateSettings)
    .values({ courseId, organisationId, enabled: true });
  const completedAt = new Date('2026-12-08T09:00:00Z');
  const [award] = await db
    .insert(schema.courseCertificates)
    .values({
      organisationId,
      enrolmentId,
      completedAt,
      completedOn: '2026-12-08',
      company: 'Northwind',
      course: 'Listening and feedback',
      recipient: 'Amelia Rose',
      issuedAt: completedAt,
    })
    .returning();
  await db
    .insert(schema.courseRenewals)
    .values({ organisationId, enrolmentId, certificateId: award.id, finishedAt: new Date() });
  // After the award, which is then the one of this completion.
  await db
    .update(schema.enrolments)
    .set({ completedAt })
    .where(eq(schema.enrolments.id, enrolmentId));
}

async function seedSurvey(db: TestDb, enrolment: typeof schema.enrolments.$inferSelect) {
  const { id: enrolmentId, organisationId, courseId, userId } = enrolment;
  const question = { id: randomUUID(), kind: 'stars', text: 'How was it?', options: [] } as const;
  await db.insert(schema.courseSurveys).values({
    courseId,
    organisationId,
    enabled: true,
    withNames: true,
    questions: [{ ...question, options: [] }],
  });
  await db.insert(schema.surveyAsked).values({ enrolmentId, organisationId, outcome: 'sent' });
  await db.insert(schema.surveyAnswers).values({
    organisationId,
    courseId,
    userId,
    answeredAt: new Date(),
    shown: true,
    answers: { [question.id]: { stars: 4 } },
  });
}

async function seedGlossary(
  db: TestDb,
  place: Pick<
    typeof schema.courseTerms.$inferInsert,
    'organisationId' | 'courseId' | 'suggestedBy'
  >,
): Promise<void> {
  const { organisationId, courseId } = place;
  await db.insert(schema.courseGlossaries).values({ organisationId, courseId, suggestions: true });
  await db.insert(schema.courseTerms).values({
    ...place,
    id: randomUUID(),
    term: 'Margin',
    meaning: 'What is left.',
    state: 'waiting',
  });
}

async function seedOwnField(db: TestDb, organisationId: string, userId: string): Promise<void> {
  const [field] = await db
    .insert(schema.ownFields)
    .values({ organisationId, about: 'person', name: 'Real field', kind: 'choice', position: 0 })
    .returning();
  const { id: fieldId, kind, isUnique } = field;
  const [option] = await db
    .insert(schema.ownFieldOptions)
    .values({ organisationId, fieldId, name: 'Real choice', position: 0 })
    .returning();
  await db
    .insert(schema.personFieldValues)
    .values({ organisationId, userId, fieldId, kind, isUnique, optionId: option.id });
}

async function seedCourseGroup(db: TestDb, enrolment: typeof schema.enrolments.$inferSelect) {
  const { organisationId, courseId, userId } = enrolment;
  const place = { organisationId, courseId };
  const [group] = await db
    .insert(schema.courseGroups)
    .values({ ...place, name: 'Real class' })
    .returning();
  await db.insert(schema.courseGroupMembers).values({ ...place, groupId: group.id, userId });
  const [set] = await db
    .insert(schema.courseGroupSets)
    .values({ ...place, name: 'Real classes' })
    .returning();
  await db
    .insert(schema.courseGroupSetGroups)
    .values({ ...place, setId: set.id, groupId: group.id });
}

/** Two people who wrote to each other, a report of one message, and the writer has messages off. */
async function seedMessages(db: TestDb, org: string, me: string, other: string): Promise<void> {
  await turnMessagesOn(db, org);
  const { messageIds } = await seedConversation(db, org, [
    [other, me, 'A reported message'],
    [me, other, 'My own message'],
    [other, me, 'An unread message'],
  ]);
  await db.insert(schema.messageReports).values({
    organisationId: org,
    messageId: messageIds[0],
    reporterId: me,
    lines: [{ byReporter: false, text: 'A reported message', at: '2026-12-01T09:00:00.000000Z' }],
  });
  await db.insert(schema.messageOptOuts).values({ organisationId: org, userId: other });
}

/** An organisation with at least one row in every table that belongs to one. */
export async function seedEveryTable(db: TestDb): Promise<string> {
  const org = await seedOrganisation(db);
  await db.insert(schema.organisationSetups).values({ organisationId: org });
  const lead = await seedPerson(db, org, { externalId: `real-${org}`, status: 'active' });
  const head = await seedPerson(db, org, { status: 'active' });
  await db
    .insert(schema.workDetails)
    .values({ organisationId: org, userId: lead, directManagerId: head, startDate: '2024-03-01' });
  await db.insert(schema.companyMoves).values({
    organisationId: org,
    startedBy: lead,
    codeHash: tokenFor(`moving ${org}`).tokenHash,
    codeExpiresAt: new Date(),
  });
  await db.insert(schema.companyArrivals).values({
    organisationId: org,
    adminId: lead,
    origin: 'https://old-lms.example.test',
    company: 'A company on its way',
    sealedKey: 'sealed',
    sealedWith: 'a key',
    counts: {},
    files: 0,
    bytes: 0,
  });
  const unit = await seedUnit(db, org);
  await db
    .insert(schema.orgUnitMembers)
    .values({ orgUnitId: unit, userId: lead, organisationId: org });
  await db
    .insert(schema.roleAssignments)
    .values({ organisationId: org, userId: lead, role: 'admin' });
  const [course] = await db
    .insert(schema.courses)
    .values({ organisationId: org, title: 'Real course', published: true, ...LINK_CONTENT })
    .returning();
  await seedCoursePicture(db, org, course.id);
  await db
    .insert(schema.courseCatalogSettings)
    .values({ organisationId: org, courseId: course.id, ...JOIN_CODE });
  await db.insert(schema.courseAnnouncements).values({
    id: randomUUID(),
    organisationId: org,
    courseId: course.id,
    title: 'Real news',
    text: 'The second lesson has a new video.',
  });
  await seedGlossary(db, { organisationId: org, courseId: course.id, suggestedBy: lead });
  await seedWiki(db, org, course.id);
  const [enrolment] = await db
    .insert(schema.enrolments)
    .values({ organisationId: org, userId: lead, courseId: course.id })
    .returning();
  await seedSurvey(db, enrolment);
  await seedCourseGroup(db, enrolment);
  await seedCertificate(db, enrolment);
  const [attempt] = await db
    .insert(schema.attempts)
    .values({ organisationId: org, enrolmentId: enrolment.id })
    .returning();
  await db.insert(schema.launchResults).values({
    launchId: randomUUID(),
    organisationId: org,
    attemptId: attempt.id,
    score: 0.8,
    coachNote: { score: 0.8, skills: [] },
  });
  await db.insert(schema.questionTries).values(questionTry(org, attempt.id));
  // One that a renewal set aside.
  const setAside = { organisationId: org, enrolmentId: enrolment.id, number: -1_999_000_001 };
  await db.insert(schema.attempts).values(setAside);
  await someoneWatching(db, org);
  await seedVideo(db, org, course.id, { uploadedBy: lead, storageUploadId: 'open' });
  const played = await seedEnrolment(db, org);
  await seedScormPackage(db, org, played.courseId);
  await launchScorm(db, played);
  await db
    .insert(schema.courseRequests)
    .values({ organisationId: org, userId: lead, courseId: played.courseId });
  const told = await seedEnrolment(db, org);
  await seedCmi5Package(db, org, told.courseId);
  await launchCmi5(db, told);
  await seedMessages(db, org, lead, told.userId);
  await seedCommunity(db, org, lead, told.userId);
  await db
    .insert(schema.communityCourses)
    .values({ organisationId: org, courseId: told.courseId, enabled: false, version: 1 });
  await db
    .insert(schema.packageLeftovers)
    .values({ organisationId: org, storagePrefix: `scorm/${org}/deleted/` });
  const [divided] = await db
    .insert(schema.courses)
    .values({ organisationId: org, title: 'Real course of modules' })
    .returning();
  const module = await seedModule(db, { organisationId: org, courseId: divided.id });
  const itemId = await seedItem(db, module);
  await db
    .insert(schema.lessonMarks)
    .values({ organisationId: org, enrolmentId: enrolment.id, itemId, reason: 'On site' });
  const { pageId } = await seedPage(db, org);
  await seedItem(db, module, 1, { ...PAGE_ITEM, pageId });
  const film = await seedVideo(db, org, divided.id, READY);
  const filmId = await seedItem(db, module, 2, fileItem(film.id));
  await db.update(schema.videos).set({ itemId: filmId }).where(eq(schema.videos.id, film.id));
  await db.insert(schema.libraryItems).values({ ...LINK_ITEM, organisationId: org });
  await db.insert(schema.questions).values({ ...QUESTION, organisationId: org, addedBy: lead });
  const kept = await seedPage(db, org);
  await db.insert(schema.lessonPageVersions).values({
    organisationId: org,
    pageId: kept.pageId,
    authorId: lead,
    keptAt: new Date(),
    doc: pageDoc('Earlier words'),
  });
  await db
    .insert(schema.libraryItems)
    .values({ ...PAGE_ITEM, organisationId: org, pageId: kept.pageId });
  // One file that an item of a course and one of the library share.
  const fileId = await seedLessonFile(db, org, { uploadedBy: lead });
  await seedItem(db, module, 5, { ...FILE_ITEM, fileId });
  const sessionId = await seedItem(db, module, 3, SESSION_ITEM);
  const listId = await seedItem(db, module, 4, collectionItem());
  const taskId = await seedItem(db, module, 6, peerItem());
  const [dividedFor] = await db
    .insert(schema.enrolments)
    .values({ organisationId: org, userId: lead, courseId: divided.id })
    .returning();
  const dateId = await seedSessionDate(db, { organisationId: org, itemId: sessionId });
  await seedEntry(db, { organisationId: org, enrolmentId: dividedFor.id, itemId: listId });
  await seedSignUp(db, {
    organisationId: org,
    enrolmentId: dividedFor.id,
    itemId: sessionId,
    dateId,
  });
  const ofLead = { organisationId: org, enrolmentId: dividedFor.id, itemId: taskId };
  const work = await seedHandIn(db, ofLead);
  const reviewed = { organisationId: org, courseId: divided.id, itemId: taskId };
  await seedPeerReview(db, { ...reviewed, reviewerAttemptId: work.attemptId });
  await db.insert(schema.libraryItems).values({ ...FILE_ITEM, organisationId: org, fileId });
  await seedAnsweredPoll(db, enrolment, pollOf({ withNames: true }));
  await db
    .insert(schema.activeCourses)
    .values({ organisationId: org, userId: lead, courseId: course.id });
  await db.insert(schema.learnerActivity).values({
    organisationId: org,
    userId: lead,
    lastActiveAt: new Date(),
  });
  await db
    .insert(schema.learningEvents)
    .values({ organisationId: org, userId: lead, courseId: course.id, kind: 'started' });
  await db
    .insert(schema.enrolmentRules)
    .values({ organisationId: org, courseId: course.id, kind: 'organisation', dueDays: 30 });
  await db
    .insert(schema.categoryRules)
    .values({ organisationId: org, category: 'Real category', kind: 'organisation' });
  const [path] = await db
    .insert(schema.learningPaths)
    .values({ organisationId: org, title: 'Real path' })
    .returning();
  await db
    .insert(schema.learningPathCourses)
    .values({ organisationId: org, pathId: path.id, courseId: course.id, position: 0 });
  await db
    .insert(schema.learningPathAssignments)
    .values({ organisationId: org, pathId: path.id, kind: 'person', userId: lead });
  const [skill] = await db
    .insert(schema.skills)
    .values({ organisationId: org, name: 'Real skill' })
    .returning();
  const [job] = await db
    .insert(schema.jobRoles)
    .values({ organisationId: org, name: 'Real job' })
    .returning();
  await db
    .insert(schema.roleSkillTargets)
    .values({ organisationId: org, jobRoleId: job.id, skillId: skill.id, targetLevel: 3 });
  await seedOwnField(db, org, lead);
  await seedBadge(db, org, { heldBy: [lead], courseId: course.id });
  await seedCompanyPolicy(db, org, { acceptedBy: [lead] });
  const report = await seedSavedReport(db, org, lead, { shared: true });
  await seedReportEmail(db, { organisationId: org, userId: lead, reportId: report });
  await seedCalendarEvent(db, org, { unitIds: [unit] });
  await seedPriorLearning(db, { organisationId: org, userId: lead });
  await db.insert(schema.learnerProfiles).values({ organisationId: org, userId: lead });
  await db
    .insert(schema.learnerSkillLevels)
    .values({ organisationId: org, userId: lead, skillId: skill.id, level: 3, source: 'manual' });
  await seedSkillPlan(db, {
    organisationId: org,
    userId: lead,
    skillId: skill.id,
    reviewer: lead,
  });
  await recordConsent(db, {
    organisationId: org,
    userId: lead,
    source: 'hr',
    granted: true,
    noticeVersion: 'v1',
  });
  await db.insert(schema.aiProviderKeys).values({
    organisationId: org,
    provider: 'openai',
    model: 'm1',
    sealedKey: 'sealed',
    sealedWith: 'k1',
    lastFour: '0001',
    inUse: true,
  });
  await db
    .insert(schema.creatiumKeys)
    .values({ organisationId: org, sealedKey: 'sealed', sealedWith: 'k1', lastFour: '0001' });
  await db.insert(schema.meetingServers).values({
    organisationId: org,
    provider: 'bigbluebutton',
    address: 'https://meet.example.test/bigbluebutton',
    sealedKey: 'sealed',
    sealedWith: 'k1',
  });
  await db
    .insert(schema.creatiumCourses)
    .values({ organisationId: org, title: 'Asked for', requestDigest: 'd1' });
  const [connection] = await db
    .insert(schema.connectorConnections)
    .values({ organisationId: org, provider: 'hubspot', sealedKey: 'sealed', sealedWith: 'k1' })
    .returning();
  const sealed = { provider: 'google_drive', sealedKey: 'sealed', sealedWith: 'k1' };
  await db
    .insert(schema.connectorApps)
    .values({ organisationId: org, clientId: 'client', ...sealed });
  await db.insert(schema.connectorSignIns).values({
    organisationId: org,
    userId: lead,
    stateHash: 'a'.repeat(64),
    expiresAt: new Date(),
    ...sealed,
  });
  await db.insert(schema.connectorRecords).values({
    connectionId: connection.id,
    organisationId: org,
    kind: 'deal',
    externalId: '1',
    title: 'A deal',
    allowedPrincipals: ['email:someone@example.test'],
  });
  await db
    .insert(schema.contextPolicies)
    .values({ organisationId: org, itemId: course.id, allowedFields: ['role', 'team'] });
  const [group] = await db
    .insert(schema.groups)
    .values({ organisationId: org, name: 'Real group' })
    .returning();
  await db
    .insert(schema.groupMembers)
    .values({ organisationId: org, groupId: group.id, userId: lead });
  await db
    .insert(schema.groupRoleMappings)
    .values({ organisationId: org, groupPath: '/Real', role: 'author' });
  await db.insert(schema.mcpSettings).values({
    organisationId: org,
    enabled: true,
    chatgpt: false,
    claude: true,
    groupsOff: ['people'],
    version: 1,
  });
  await seedInbox(db, org, lead, course.id);
  await db.insert(schema.courseEmailSettings).values({ organisationId: org });
  await db
    .insert(schema.courseBackupSettings)
    .values({ organisationId: org, every: 'weekly', keep: 3 });
  await seedCourseBackup(db, { organisationId: org, courseId: course.id });
  await db
    .insert(schema.courseBackupChecks)
    .values({ organisationId: org, courseId: course.id, outcome: 'made' });
  await db
    .insert(schema.dueReminderSettings)
    .values({ organisationId: org, enabled: true, daysBefore: [7, 1], daysAfter: [1, 7] });
  // One for the whole server, so they are there already when a second company is seeded.
  const now = new Date();
  await db
    .insert(schema.backgroundJobs)
    .values({
      name: 'mail',
      runId: randomUUID(),
      startedAt: now,
      heartbeatAt: now,
      outcome: 'running',
      failures: 0,
    })
    .onConflictDoNothing();
  await db.insert(schema.mailQueueTurn).values({}).onConflictDoNothing();
  await db
    .insert(schema.mailQueueLook)
    .values({ lookedAt: new Date(), writtenBy: '0' })
    .onConflictDoNothing();
  await db
    .insert(schema.mailQueue)
    .values({ organisationId: org, userId: lead, kind: 'news', courseId: course.id, key: 'one' });
  await seedWebhook(db, org, { userId: lead, courseId: course.id });
  await db.insert(schema.pendingImportCodes).values({ organisationId: org, personId: lead });
  const picture = {
    organisationId: org,
    contentType: 'image/png',
    bytes: Buffer.from('x'),
  } as const;
  await db.insert(schema.learnerBackgrounds).values(picture);
  await db.insert(schema.signInPictures).values(picture);
  await db.insert(schema.adminHomePictures).values(picture);
  await db.insert(schema.brandLogos).values(picture);
  await db.insert(schema.brandIcons).values(picture);
  await db.insert(schema.aiCoaches).values({
    organisationId: org,
    name: 'Ada',
    pictureVersion: randomUUID(),
    pictureType: picture.contentType,
    pictureBytes: picture.bytes,
  });
  await db
    .insert(schema.brandLooks)
    .values({ organisationId: org, mainColor: '#7A1F2B', accentColor: '#C2410C' });
  const service = { alias: `sso-${org}`, organisationId: org };
  await db.insert(schema.signInServices).values(service);
  await db.insert(schema.vouchedAccounts).values({ ...service, subject: `account-${org}` });
  await db
    .insert(schema.googleAccounts)
    .values({ googleId: `google-${org}`, subject: `account-${org}`, emailHash: 'x' });
  await db.insert(schema.companySignUps).values({
    id: randomUUID(),
    organisationId: org,
    personId: lead,
    name: 'Another school',
    slug: `school-${org}`,
    email: `${lead}@example.test`,
    codeHash: createHash('sha256').update(lead).digest('hex'),
    expiresAt: new Date('2026-12-21T00:00:00Z'),
  });
  await db
    .insert(schema.companyRegistrations)
    .values({ organisationId: org, domains: ['example.test'] });
  await db.insert(schema.companyJoinRequests).values({
    id: randomUUID(),
    organisationId: org,
    email: `joins-${org}@example.test`,
    codeHash: createHash('sha256').update(org).digest('hex'),
    expiresAt: new Date('2036-01-01T00:00:00Z'),
    confirmedAt: new Date(),
  });
  await db.insert(schema.calendarLinks).values({
    organisationId: org,
    userId: lead,
    keyHash: createHash('sha256').update(`calendar ${org}`).digest('hex'),
  });
  await db.insert(schema.learnerNotes).values({
    id: randomUUID(),
    organisationId: org,
    userId: lead,
    courseId: course.id,
    text: 'Real note',
    atSeconds: 83,
  });
  await db.insert(schema.personInvites).values({
    organisationId: org,
    userId: lead,
    tokenHash: createHash('sha256').update(org).digest('hex'),
    expiresAt: new Date('2026-12-21T00:00:00Z'),
  });
  await db.transaction((tx) =>
    recordAudit(
      tx,
      { id: lead, organisationId: org, requestId: 'req-real' },
      { action: 'person.created', targetId: lead, details: {} },
    ),
  );
  await createScimToken(
    db,
    { id: lead, organisationId: org, requestId: 'req-real' },
    anyone,
    tokenFor('Real directory'),
  );
  const toolId = await seedEveryLtiTable(db, org);
  const test = await seedItem(db, module, 7, { ...toolItem(toolId), activity: 'assessment' });
  await db
    .insert(schema.assessmentSkills)
    .values({ organisationId: org, courseItemId: test, skillId: skill.id });
  await db
    .insert(schema.courseSkills)
    .values({ organisationId: org, courseId: course.id, skillId: skill.id });
  return org;
}
