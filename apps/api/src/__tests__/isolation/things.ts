import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { and, eq, inArray } from 'drizzle-orm';
import { type PgColumn } from 'drizzle-orm/pg-core';
import { type Express } from 'express';
import { deleteCourse, schema } from '@open-lms/db';
import {
  ASSIGNMENT_ITEM,
  COACH_CONTENT,
  LINK_CONTENT,
  questionsItem,
  questionTry,
  renewIdsInside,
  seedCaptions,
  seedCourse,
  seedCourseFile,
  seedItem,
  seedPriorLearning,
  seedQuestion,
  seedSkillPlan,
  unnamed,
  VIDEO_CONTENT,
  type OpenTestDb,
} from '@open-lms/db/testing';
import { type MultipartStore } from '../../storage/multipart-store.js';
import { type ObjectStore } from '../../storage/object-store.js';
import { libraryPackage } from './library-package.js';
import { keepRealCmi5Records } from './played-package.js';
import { teamRequest } from './team-request.js';

/** The same in both organisations: it opens a course of the caller's own only. */
export const JOIN_CODE = 'HJKM2345';

type Row = Record<string, unknown> & { id: string };

/** One of each thing an organisation has that a request can name. */
export interface Things {
  noticeGroup: string;
  notification: string;
  /** On the page of `course`. */
  announcement: string;
  /** A suggestion that waits in the glossary of `course`. */
  term: string;
  /** A term that is in the glossary of `course`. Only such a term can be deleted. */
  acceptedTerm: string;
  scheduled: string;
  iconVersion: string;
  lead: string;
  leadEmail: string;
  person: string;
  group: string;
  /** A group of `course` itself, and a set that it is in. */
  courseGroup: string;
  /** Of the same course, as a set has at least two. */
  otherCourseGroup: string;
  courseGroupSet: string;
  /** One the company directory keeps, which only SCIM changes. */
  scimGroup: string;
  mapping: string;
  jobRole: string;
  badge: string;
  badgeAward: string;
  companyPolicy: string;
  /** Somebody who waits for an admin's yes. */
  joinRequest: string;
  savedReport: string;
  calendarEvent: string;
  ownField: string;
  /** A choice of that field, which is a list. */
  ownOption: string;
  unit: string;
  skill: string;
  /** The caller and somebody else, a message of each, and a report of an earlier one. */
  conversation: string;
  message: string;
  ownMessage: string;
  messageReport: string;
  /** A post of somebody else, which is reported, and one of the caller. */
  communityPost: string;
  ownCommunityPost: string;
  course: string;
  dividedCourse: string;
  /** The lead asked for this one, and nobody answered yet. */
  askedCourse: string;
  courseRequest: string;
  /** Of somebody who reports to the lead. */
  teamRequest: string;
  videoCourse: string;
  ltiCourse: string;
  module: string;
  item: string;
  rule: string;
  categoryRule: string;
  path: string;
  assignment: string;
  certificate: string;
  /** The caller's own, on `course`. They have one on `item` too. */
  note: string;
  libraryItem: string;
  question: string;
  /** A SCORM package in the library, for any course. */
  libraryPackage: string;
  /** Kept in the library, so nobody is reading it. */
  page: string;
  pagePicture: string;
  /** An uploaded file that is in storage, and the item of the divided course that it is. */
  file: string;
  fileItem: string;
  /** A course file the LMS made by itself. It is in storage. */
  backup: string;
  pageVersion: string;
  /** On the page that the authors of `course` write together. */
  wikiPicture: string;
  /** A page in the divided course, and the picture in it. */
  pageItem: string;
  itemPicture: string;
  /** An item of the divided course that plays a file in storage. */
  videoItem: string;
  /** A poll that shows names, and the course it is in. */
  pollCourse: string;
  pollItem: string;
  attempt: string;
  /** A classroom session in `dividedCourse`, a date of it, and the caller's place on that. */
  sessionItem: string;
  sessionDate: string;
  sessionAttempt: string;
  signUp: string;
  /** At a lesson of questions, in `dividedCourse`. */
  questionAttempt: string;
  /** The try that runs there, at its only question. */
  questionTry: string;
  /** The attempt of the caller at a collection in `dividedCourse`. */
  entryAttempt: string;
  /** Entries in it: each of these is changed by one request, and the third one waits. */
  entry: string;
  oldEntry: string;
  waitingEntry: string;
  spareEntry: string;
  /** Waits for a review, in `dividedCourse`. */
  handIn: string;
  /** The attempt it is in, and the assignment of that attempt. */
  handInAttempt: string;
  handInLesson: string;
  /** The file of `handIn`. */
  handInFile: string;
  /** What the caller said of the work of somebody else, and that work. */
  peerReview: string;
  reviewedWork: string;
  /** At an assignment nothing was handed in for. */
  openAttempt: string;
  /** The caller's, playing a file that is in storage. */
  playedCourse: string;
  /** The file it plays, which has captions in English. */
  playedVideo: string;
  /** The caller's, of a coach. */
  launch: string;
  video: string;
  /** One that was deleted, and can be brought back. */
  deletedCourse: string;
  /** One that was taken out of `dividedCourse`, and can be brought back. */
  removedItem: string;
  /** A certificate from elsewhere of the caller, and one of `person`. Nobody reviewed them. */
  priorLearning: string;
  theirPriorLearning: string;
  ltiTool: string;
  sharedCourse: string;
  ltiChoice: string;
  lineItem: string;
  scimToken: string;
  webhook: string;
}

type Entries = Pick<Things, 'entryAttempt' | 'entry' | 'oldEntry' | 'waitingEntry' | 'spareEntry'>;
/** When each of them was last changed. */
export const ENTRY_SEEN = '2026-01-01T09:00:00.000Z';

/** What `seedEveryTable` leaves to be found. */
type Found = Omit<
  Things,
  | keyof Entries
  | 'launch'
  | 'playedCourse'
  | 'playedVideo'
  | 'deletedCourse'
  | 'removedItem'
  | 'libraryPackage'
  | 'theirPriorLearning'
  | 'otherCourseGroup'
  | 'acceptedTerm'
  | 'questionAttempt'
  | 'questionTry'
  | 'openAttempt'
  | 'teamRequest'
>;

export type Db = OpenTestDb['db'];
export type Server = Express;

/** Finds them among the rows of `seedEveryTable`. `lead` is its admin, `person` someone else. */
async function thingsOf(db: Db, org: string): Promise<Found> {
  const first = async (table: unknown, is: (row: Row) => boolean = () => true) => {
    const rows = (await db.select().from(table as typeof schema.users)) as unknown as Row[];
    const row = rows.find((one) => one.organisationId === org && is(one));
    if (!row) {
      throw new Error('seedEveryTable has no such row');
    }
    return row;
  };
  const { id: lead, email } = await first(schema.users, (row) => row.externalId === `real-${org}`);
  const course = await first(schema.courses, (row) => row.title === 'Real course');
  const module = await first(schema.courseModules);
  const enrolment = await first(
    schema.enrolments,
    (row) => row.userId === lead && row.courseId === course.id,
  );
  const attempt = await first(schema.attempts, (row) => row.enrolmentId === enrolment.id);
  const signUp = await first(schema.sessionSignUps);
  const asked = await first(schema.courseRequests);
  const review = await first(schema.peerReviews);
  const handIn = await first(schema.handIns, ({ id }) => id !== review.handInId);
  const video = await first(schema.videos, (row) => row.state === 'uploading');
  const lineItem = await first(schema.ltiLineItems);
  const pageItem = await first(schema.courseItems, ({ kind }) => kind === 'page');
  const fileItem = await first(schema.courseItems, ({ kind }) => kind === 'file');
  const poll = await first(schema.courseItems, ({ kind }) => kind === 'poll');
  const kept = await first(schema.libraryItems, ({ kind }) => kind === 'page');
  const pageOf = (item: Row) => first(schema.lessonPages, ({ id }) => id === item.pageId);
  return {
    noticeGroup: (await first(schema.notificationGroups)).id,
    notification: (await first(schema.notificationReceipts, (row) => row.openedAt === null))
      .notificationId as string,
    announcement: (await first(schema.courseAnnouncements)).id,
    term: (await first(schema.courseTerms, (row) => row.state === 'waiting')).id,
    scheduled: (await first(schema.notifications, (row) => row.sentAt === null)).id,
    iconVersion: (await first(schema.brandIcons)).version as string,
    lead,
    leadEmail: email as string,
    person: (await first(schema.users, (row) => row.id !== lead)).id,
    group: (await first(schema.groups, (row) => row.source === 'manual')).id,
    courseGroup: (await first(schema.courseGroups)).id,
    courseGroupSet: (await first(schema.courseGroupSets)).id,
    scimGroup: (await first(schema.groups, (row) => row.source === 'scim')).id,
    mapping: (await first(schema.groupRoleMappings)).id,
    jobRole: (await first(schema.jobRoles)).id,
    badge: (await first(schema.badges)).id,
    badgeAward: (await first(schema.badgeAwards)).id,
    companyPolicy: (await first(schema.companyPolicies)).id,
    joinRequest: (await first(schema.companyJoinRequests)).id,
    savedReport: (await first(schema.savedReports)).id,
    calendarEvent: (await first(schema.calendarEvents)).id,
    ownField: (await first(schema.ownFields)).id,
    ownOption: (await first(schema.ownFieldOptions)).id,
    unit: (await first(schema.orgUnits)).id,
    skill: (await first(schema.skills)).id,
    conversation: (await first(schema.messageConversations)).id,
    message: (await first(schema.messages, ({ body }) => body === 'An unread message')).id,
    ownMessage: (await first(schema.messages, ({ senderId }) => senderId === lead)).id,
    messageReport: (await first(schema.messageReports)).id,
    communityPost: (await first(schema.communityReports)).postId as string,
    ownCommunityPost: (
      await first(schema.communityPosts, (row) => row.authorId === lead && row.parentId === null)
    ).id,
    course: course.id,
    dividedCourse: module.courseId as string,
    courseRequest: asked.id,
    askedCourse: asked.courseId as string,
    videoCourse: video.courseId as string,
    ltiCourse: lineItem.courseId as string,
    lineItem: lineItem.id,
    module: module.id,
    item: (await first(schema.courseItems, ({ kind }) => kind === 'link')).id,
    file: fileItem.fileId as string,
    fileItem: fileItem.id,
    backup: (await first(schema.courseBackups)).id,
    pollCourse: poll.courseId as string,
    pollItem: poll.id,
    pageItem: pageItem.id,
    itemPicture: ((await pageOf(pageItem)).pictureIds as string[])[0],
    wikiPicture: ((await pageOf(await first(schema.courseWikis))).pictureIds as string[])[0],
    videoItem: (await first(schema.courseItems, ({ videoId }) => videoId !== null)).id,
    page: kept.pageId as string,
    pageVersion: (await first(schema.lessonPageVersions)).id,
    pagePicture: ((await pageOf(kept)).pictureIds as string[])[0],
    certificate: (await first(schema.courseCertificates)).id,
    note: (await first(schema.learnerNotes)).id,
    rule: (await first(schema.enrolmentRules)).id,
    categoryRule: (await first(schema.categoryRules)).id,
    path: (await first(schema.learningPaths)).id,
    assignment: (await first(schema.learningPathAssignments)).id,
    libraryItem: (await first(schema.libraryItems)).id,
    question: (await first(schema.questions)).id,
    attempt: attempt.id,
    sessionItem: (await first(schema.courseItems, ({ kind }) => kind === 'session')).id,
    sessionDate: signUp.dateId as string,
    sessionAttempt: signUp.attemptId as string,
    signUp: signUp.id,
    handIn: handIn.id,
    handInAttempt: handIn.attemptId as string,
    handInLesson: (await first(schema.courseItems, ({ kind }) => kind === 'assignment')).id,
    handInFile: (await first(schema.handInFiles, (row) => row.handInId === handIn.id)).id,
    peerReview: review.id,
    reviewedWork: review.handInId as string,
    video: video.id,
    priorLearning: (await first(schema.priorLearning)).id,
    ltiTool: (await first(schema.ltiTools)).id,
    sharedCourse: (await first(schema.ltiSharedCourses)).id,
    ltiChoice: (await first(schema.ltiChoices)).id,
    scimToken: (await first(schema.scimTokens)).id,
    webhook: (await first(schema.webhooks)).id,
  };
}

/** `seedEveryTable` leaves these apart. Joined, a request that parts them has work to do. */
async function join(db: Db, organisationId: string, things: Found): Promise<void> {
  const { lead, person, unit, group, scimGroup, skill, dividedCourse } = things;
  await db
    .update(schema.courseCatalogSettings)
    .set({ enabled: true })
    .where(eq(schema.courseCatalogSettings.courseId, things.course));
  await db
    .insert(schema.courseCatalogSettings)
    .values({ organisationId, courseId: dividedCourse, joinCode: JOIN_CODE });
  await db
    .update(schema.ltiTools)
    .set({ deepLinkUrl: schema.ltiTools.targetLinkUri })
    .where(eq(schema.ltiTools.id, things.ltiTool));
  await db
    .update(schema.ltiChoices)
    .set({ userId: lead, expiresAt: new Date(Date.now() + 3_600_000) })
    .where(eq(schema.ltiChoices.id, things.ltiChoice));
  const held = { organisationId, userId: person };
  await seedSkillPlan(db, { ...held, skillId: skill, reviewer: lead });
  await db.insert(schema.orgUnitMembers).values({ ...held, orgUnitId: unit });
  await db.insert(schema.groupMembers).values([
    { ...held, groupId: group },
    { ...held, groupId: scimGroup },
  ]);
  await db.insert(schema.connectorConnections).values({
    ...held,
    provider: 'google_drive',
    sealedKey: 'sealed',
    sealedWith: 'k1',
  });
  await db.insert(schema.roleAssignments).values({ ...held, role: 'manager', orgUnitId: unit });
  await db
    .insert(schema.enrolments)
    .values({ organisationId, userId: lead, courseId: dividedCourse })
    .onConflictDoNothing();
  await db.insert(schema.learnerNotes).values({
    id: randomUUID(),
    organisationId,
    userId: lead,
    courseId: dividedCourse,
    itemId: things.item,
    text: 'Real note on a lesson',
  });
  await db
    .update(schema.courses)
    .set({ published: true })
    .where(eq(schema.courses.id, dividedCourse));
}

/** A person in the middle of a session with a coach. */
async function launchCoach(db: Db, organisationId: string, userId: string): Promise<string> {
  const [course] = await db
    .insert(schema.courses)
    .values({
      organisationId,
      title: 'Real coach',
      published: true,
      ...COACH_CONTENT,
    })
    .returning();
  const [enrolment] = await db
    .insert(schema.enrolments)
    .values({ organisationId, userId, courseId: course.id })
    .returning();
  const launchId = randomUUID();
  await db
    .insert(schema.attempts)
    .values({ organisationId, enrolmentId: enrolment.id, state: { launchId } });
  return launchId;
}

/** Questions that the person has begun to answer. */
async function openQuestions(
  db: Db,
  organisationId: string,
  { dividedCourse: courseId, module: id, lead }: Found,
): Promise<Pick<Things, 'questionAttempt' | 'questionTry'>> {
  const item = questionsItem({ questionIds: [await seedQuestion(db, organisationId)] });
  const itemId = await seedItem(db, { id, organisationId, courseId }, 9, item);
  const isTheirs = and(
    eq(schema.enrolments.courseId, courseId),
    eq(schema.enrolments.userId, lead),
  );
  const [{ id: enrolmentId }] = await db.select().from(schema.enrolments).where(isTheirs);
  const [attempt] = await db
    .insert(schema.attempts)
    .values({ organisationId, enrolmentId, itemId, number: 9 })
    .returning();
  const running = { answers: [], score: null, passed: null, finishedAt: null };
  const [one] = await db
    .insert(schema.questionTries)
    .values({ ...questionTry(organisationId, attempt.id), ...running })
    .returning();
  return { questionAttempt: attempt.id, questionTry: one.id };
}

/** More entries where the one of `seedEveryTable` is. */
async function entries(db: Db, organisationId: string): Promise<Entries> {
  const { collectionEntries } = schema;
  const own = eq(collectionEntries.organisationId, organisationId);
  const [{ attemptId, answers }] = await db.select().from(collectionEntries).where(own);
  const row = { organisationId, attemptId, answers, updatedAt: new Date(ENTRY_SEEN) };
  const made = [new Date(), new Date(), null, new Date()].map((approvedAt) => ({
    ...row,
    id: randomUUID(),
    approvedAt,
  }));
  await db.insert(collectionEntries).values(made);
  const [entry, oldEntry, waitingEntry, spareEntry] = made.map(({ id }) => id);
  return { entryAttempt: attemptId, entry, oldEntry, waitingEntry, spareEntry };
}

/** An assignment that the person has begun, with nothing handed in. */
async function openAssignment(db: Db, organisationId: string, things: Found): Promise<string> {
  const { dividedCourse: courseId, module: id, handInAttempt } = things;
  const itemId = await seedItem(db, { id, organisationId, courseId }, 10, ASSIGNMENT_ITEM);
  const [{ enrolmentId }] = await db
    .select()
    .from(schema.attempts)
    .where(eq(schema.attempts.id, handInAttempt));
  const [attempt] = await db
    .insert(schema.attempts)
    .values({ organisationId, enrolmentId, itemId, number: 10 })
    .returning();
  return attempt.id;
}

/** An uploaded video the person may watch. */
async function videoToWatch(
  db: Db,
  organisationId: string,
  userId: string,
): Promise<Pick<Things, 'playedCourse' | 'playedVideo'>> {
  const values = { organisationId, title: 'Real video', ...VIDEO_CONTENT, published: false };
  const [course] = await db.insert(schema.courses).values(values).returning();
  const video = await seedCourseFile(db, organisationId, course.id);
  await seedCaptions(db, organisationId, video.id);
  const isIt = eq(schema.courses.id, course.id);
  await db.update(schema.courses).set({ published: true }).where(isIt);
  await db.insert(schema.enrolments).values({ organisationId, userId, courseId: course.id });
  return { playedCourse: course.id, playedVideo: video.id };
}

/** Puts the bytes of `playedCourse` in storage, and of `videoItem` when the course of that is named. */
export async function storeVideo(
  db: Db,
  media: ObjectStore,
  { playedCourse, dividedCourse }: Pick<Things, 'playedCourse'> & Partial<Things>,
): Promise<void> {
  const courseIds = [playedCourse, ...(dividedCourse ? [dividedCourse] : [])];
  const bytes = Buffer.from('video');
  const files = await db
    .update(schema.videos)
    .set({ byteSize: bytes.length })
    .where(inArray(schema.videos.courseId, courseIds))
    .returning();
  const contentType = 'application/octet-stream';
  for (const { storageKey } of files) {
    await media.put(storageKey, Readable.from([bytes]), { length: bytes.length, contentType });
  }
}

/** Puts the bytes of `file` and of `backup` in storage. */
export async function storeFile(
  db: Db,
  media: ObjectStore,
  { file, backup }: Things,
): Promise<void> {
  const bytes = Buffer.from('%PDF-1.7 %%EOF');
  const [{ storageKey }] = await db
    .update(schema.lessonFiles)
    .set({ byteSize: bytes.length })
    .where(eq(schema.lessonFiles.id, file))
    .returning();
  const [made] = await db
    .select()
    .from(schema.courseBackups)
    .where(eq(schema.courseBackups.id, backup));
  const options = { length: bytes.length, contentType: 'application/octet-stream' };
  for (const key of [storageKey, made.storageKey]) {
    await media.put(key, Readable.from([bytes]), options);
  }
}

/** Which deletion that is, for a request that has to say so. */
export const DELETION = '2026-03-01T10:00:00.000000Z';

async function deletedCourse(db: Db, organisationId: string): Promise<string> {
  const id = await seedCourse(db, organisationId, { published: false });
  await deleteCourse(db, unnamed(organisationId), id);
  const deletedAt = new Date(DELETION);
  await db.update(schema.courses).set({ deletedAt }).where(eq(schema.courses.id, id));
  return id;
}

/** The same for a lesson taken out of a course, which can come back for a month only. */
export const REMOVAL = new Date().toISOString().replace('Z', '000Z');

async function removedItem(db: Db, organisationId: string, courseId: string): Promise<string> {
  const place = { organisationId, courseId };
  const [{ id }] = await db
    .insert(schema.courseItems)
    .values({
      ...LINK_CONTENT,
      ...place,
      title: 'Taken out',
      position: 0,
      removedAt: new Date(REMOVAL),
    })
    .returning();
  return id;
}

async function acceptedTerm(db: Db, organisationId: string, courseId: string) {
  const id = randomUUID();
  const words = { term: 'Yield', meaning: 'What a field gives.', state: 'accepted' as const };
  await db.insert(schema.courseTerms).values({ id, organisationId, courseId, ...words });
  return id;
}

async function otherCourseGroup(db: Db, organisationId: string, courseId: string) {
  const values = { organisationId, courseId, name: 'Other real class' };
  const [{ id }] = await db.insert(schema.courseGroups).values(values).returning();
  return id;
}

/** One of each thing of an organisation made by `seedEveryTable`. */
export async function seedThings(db: Db, organisationId: string): Promise<Things> {
  await db
    .insert(schema.groups)
    .values({ organisationId, name: 'Directory', source: 'scim', sourceId: 'directory' });
  const things = await thingsOf(db, organisationId);
  await join(db, organisationId, things);
  // Creatium made its course, so a new one can start from it.
  await db
    .update(schema.creatiumCourses)
    .set({ status: 'ready', courseId: things.course, lessonId: 'lesson-1' })
    .where(eq(schema.creatiumCourses.organisationId, organisationId));
  // A category is there once a course has it. A draft is given to nobody.
  await seedCourse(db, organisationId, { category: 'Real category', published: false });
  const { lead, person } = things;
  await keepRealCmi5Records(db, organisationId, lead);
  return {
    ...things,
    ...(await videoToWatch(db, organisationId, lead)),
    launch: await launchCoach(db, organisationId, lead),
    ...(await openQuestions(db, organisationId, things)),
    ...(await entries(db, organisationId)),
    openAttempt: await openAssignment(db, organisationId, things),
    deletedCourse: await deletedCourse(db, organisationId),
    removedItem: await removedItem(db, organisationId, things.dividedCourse),
    libraryPackage: await libraryPackage(db, organisationId, lead),
    acceptedTerm: await acceptedTerm(db, organisationId, things.course),
    theirPriorLearning: await seedPriorLearning(db, { organisationId, userId: person }),
    otherCourseGroup: await otherCourseGroup(db, organisationId, things.course),
    teamRequest: await teamRequest(db, organisationId, lead),
  };
}

/** Storage has to know the upload too, or it is given up. */
export async function openUpload(db: Db, media: MultipartStore, { video }: Things): Promise<void> {
  const row = eq(schema.videos.id, video);
  const [{ storageKey }] = await db.select().from(schema.videos).where(row);
  const storageUploadId = await media.start(storageKey);
  await db.update(schema.videos).set({ storageUploadId }).where(row);
}

/**
 * The seed gives every organisation the same looks and settings. These differ, or an answer with
 * another organisation's would read the same.
 */
export async function setApart(db: Db, organisationId: string): Promise<void> {
  const own = <T extends { organisationId: PgColumn }>(table: T) =>
    eq(table.organisationId, organisationId);
  const { aiCoaches, aiProviderKeys, brandLogos, brandLooks } = schema;
  const { connectorApps, coursePictures, learnerBackgrounds, mcpSettings } = schema;
  const { adminHomePictures, signInPictures } = schema;
  const bytes = Buffer.from('theirs');
  await renewIdsInside(db, organisationId);
  await db.update(aiCoaches).set({ name: 'Theirs', pictureBytes: bytes }).where(own(aiCoaches));
  await db.update(aiProviderKeys).set({ model: 'theirs' }).where(own(aiProviderKeys));
  await db.update(schema.creatiumKeys).set({ lastFour: 'them' }).where(own(schema.creatiumKeys));
  const address = 'https://theirs.example.test/bigbluebutton';
  await db.update(schema.meetingServers).set({ address }).where(own(schema.meetingServers));
  await db.update(brandLogos).set({ bytes }).where(own(brandLogos));
  await db.update(schema.brandIcons).set({ bytes }).where(own(schema.brandIcons));
  await db.update(coursePictures).set({ bytes }).where(own(coursePictures));
  await db.update(learnerBackgrounds).set({ bytes }).where(own(learnerBackgrounds));
  await db.update(signInPictures).set({ bytes }).where(own(signInPictures));
  await db.update(adminHomePictures).set({ bytes }).where(own(adminHomePictures));
  await db.update(brandLooks).set({ mainColor: '#000001' }).where(own(brandLooks));
  await db
    .update(schema.courseBackupSettings)
    .set({ keep: 9 })
    .where(own(schema.courseBackupSettings));
  const theirs = eq(schema.organisations.id, organisationId);
  await db
    .update(schema.organisations)
    .set({
      learnerTheme: 'studio',
      learnerLayout: { ground: 'plain', text: 'large', spacing: 'roomy' },
    })
    .where(theirs);
  await db.update(connectorApps).set({ clientId: 'theirs' }).where(own(connectorApps));
  await db.update(mcpSettings).set({ chatgpt: true }).where(own(mcpSettings));
  await db.update(schema.messageSettings).set({ version: 2 }).where(own(schema.messageSettings));
  await db
    .update(schema.communitySettings)
    .set({ version: 2 })
    .where(own(schema.communitySettings));
}
