// The course, enrolment and progress routes of the mock API: the same paths, statuses and error
// codes as the real one. Each access token has its own copy, so tests do not see each other.
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readPolicy, savePolicy } from './certificates.ts';
import { listTheirs, reviewTheirs } from './prior-learning.ts';
import {
  correctLessonGrade,
  gradebookFile,
  gradebookOf,
  readGrading,
  readLessonGrade,
  saveGrading,
} from './grades.ts';
import { checkGradeFile, saveGradeFile, type GradeCall } from './grade-file.ts';
import {
  listAssessmentSkills,
  readSkillLinks,
  saveSkillLinks,
  skillEvidence,
} from './skill-links.ts';
import { listPlans, readPlan, stepInPlan } from './skill-plans.ts';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  endOfDay,
  ENROLMENT_LIST_TYPE,
  ENROLMENT_REVIEW_CHANGED,
  IMPORT_MEDIA_TYPE,
  RemoveEnrolmentQuery,
} from '@open-lms/contracts';
import type {
  CopyCourseBody,
  BrandPicture,
  BulkDueBody,
  BulkDueCheckBody,
  Course,
  CourseCover,
  Enrolment,
  EnrolmentRule,
  LessonHistory,
  MarkLessonBody,
  Permission,
  PictureBody,
  Person,
  PersonCourse,
  RenameCategoryBody,
  ReportCourse,
  UndoLessonBody,
} from '@open-lms/contracts';
import {
  addModuleBehind,
  canOpen,
  copyModules,
  counted,
  coursesPlaying,
  isDivided,
  publishedUnseen,
  readModules,
  restoreItem,
  saveModules,
  stored,
} from './admin-modules.ts';
import { hasOpenAiKey, wantsPictures } from './ai-provider.ts';
import { failure, type Answer, type SentCode } from './answers.ts';
import { categoriesToFill, categoryRefused } from './category-limit.ts';
import { changedMeanwhile, type SeenBefore } from './changed-meanwhile.ts';
import { changeBulkDue, checkBulkDue } from './bulk-due.ts';
import { mark, takeBack } from './completion-mark.ts';
import { addCourseParts } from './course-parts.ts';
import {
  changeDates,
  changeRuleDue,
  daysFromNow,
  dueRefused,
  type DueSent,
  removeOwn,
  withDue,
} from './course-due.ts';
import { publishedUnseen as publishedSince } from './delete-seen.ts';
import { checkAssignFile, saveAssignFile, type FileCall } from './assign-file.ts';
import { checkList, saveList, type ListCall } from './enrolment-list.ts';
import { checkGiveCourses, saveGiveCourses } from './give-courses.ts';
import { checkSpreadsheet, importSpreadsheet, type GivenCourse } from './course-spreadsheet.ts';
import {
  COURSES,
  completedEarlier,
  confirmed,
  CROWD,
  enrolled,
  fileCourses,
  notOpened,
  opened,
  seedCourses,
  SMALL_CLASSES,
  watched,
  type Enrolled,
} from './courses-data.ts';
import {
  deletedOf,
  dropDeleted,
  listDeleted,
  restoreDeleted,
  withDeleted,
  type DeletedChange,
  type DeletedOne,
} from './deleted-courses.ts';
import { ownDueOf } from './due-body.ts';
import { markedLesson, markLesson, unmarkLesson } from './lesson-mark.ts';
import {
  countCategoryRule,
  createCategoryRule,
  deleteCategoryRule,
  listCategoryRules,
} from './category-rules.ts';
import { createRule, deleteRule, dryRun, type RuleBook } from './enrolment-rules.ts';
import { fileOf, fileOfAll, standing } from './learner-file.ts';
import { amongAsked } from './learners-among.ts';
import { readUploadsWith } from './library.ts';
import { findUnit } from './org-tree-read.ts';
import { countUses, treeNow } from './org-tree.ts';
import { FIXTURES } from './people-data.ts';
import {
  peopleNow,
  peopleOfUnits,
  permissionsNow,
  personaFailure,
  readJson,
  readText,
  send,
  tokenOf,
  whoCalls,
} from './people.ts';
import { learningIn, readLearningWith } from './person-learning.ts';
import { UNREACHABLE } from './personas.ts';
import { progressReach } from './progress-reach.ts';
import { goesLiveUnseen, publishedMeanwhile } from './published-meanwhile.ts';
import { listRemoved } from './removed-items.ts';
import { renameCategory } from './rename-category.ts';
import { scoredClasses } from './scored-class.ts';
import { teamClasses } from './team-classes.ts';

/** What a test can make the course routes do for one token (see helpers/courses-api.ts). */
export type CoursesControl =
  | { op: 'fail'; mode: 'down' | 'broken' | 'forbidden' | null }
  | { op: 'delete'; id: string }
  | ({ op: 'deleted'; id: string } & DeletedChange)
  /** More people are in every course than one file holds. */
  | { op: 'too_many' }
  /** There are as many course categories as there can be. */
  | { op: 'fill_categories' }
  /** Someone else adds a module to a course. */
  | { op: 'add_module'; id: string; title: string }
  /** Someone else uploads another file in place of a course's video. */
  | { op: 'replace_file'; id: string; fileName: string }
  /** Someone else makes a draft with nothing in it. */
  | { op: 'draft'; id: string; title: string }
  /** Some people were tested in two of the courses. */
  | { op: 'score' }
  /** The next enrolment asked for is refused, once. */
  | { op: 'refuse_enrolment' }
  /** The next one gets an answer that does not say whether it was saved, once. */
  | { op: 'break_enrolment' }
  /** The next time a course says what it is made of fails, once. */
  | { op: 'refuse_modules' }
  /** The next import of a file is saved, and its answer never comes. */
  | { op: 'lose_import' }
  | { op: 'file' };

type CoursePicture = BrandPicture;

interface State {
  courses: Course[];
  /** Those that can be brought back, the one deleted last first. */
  deleted: DeletedOne[];
  /** The ids of the courses this token made. */
  made: Set<string>;
  enrolments: Enrolled[];
  removalReviews: Map<string, string>;
  rules: EnrolmentRule[];
  /** See RuleBook. */
  byRule: Set<string>;
  /** Enrolments that a list of another system gave, so that a list may take them away. */
  byList: Set<string>;
  tooMany: boolean;
  refuseNext: boolean;
  breakNext: boolean;
  refuseModules: boolean;
  loseNext: boolean;
  /** The courses each import of a file made, by its key. */
  imports: Map<string, number>;
  failure: Extract<CoursesControl, { op: 'fail' }>['mode'];
  /** Pictures being made, by course: how often each was asked about. */
  making: Map<string, number>;
  /** Manual previews are for one tab and never set the published cover. */
  previews: Map<string, { courseId: string; asks: number }>;
  /** The uploaded pictures, by course. */
  pictures: Map<string, CoursePicture>;
  /** Every request served, as "METHOD path?query". */
  log: string[];
}
interface Call {
  token: string;
  /** The ids of the people a manager of some units sees; null for a caller who sees everyone. */
  mine: ReadonlySet<string> | null;
  state: State;
  query: URLSearchParams;
  body: Partial<Course> &
    DueSent & { endsAt?: string | null; endsAtWas?: string | null; coverIsDefault?: boolean };
  /** The body when it is a file. */
  text?: string;
}
interface Route {
  method: string;
  pattern: RegExp;
  access: Permission;
  /** A role over a unit opens it too, for the people of that unit and below. */
  overUnits?: true;
  /** Null: no answer comes. */
  run: (call: Call, parts: string[]) => Answer | null;
}

const CONTROL_PATH = '/__courses/control';
const LOG_PATH = '/__courses/log';
const CREATED = 201;
const DEFAULT_LIMIT = 25;
const ASKS_BEFORE_MADE = 2;
/** What the mock "makes" for every course: one of the default photos. */
const MADE = readFileSync(
  new URL(
    '../../apps/web/app/admin/(shell)/courses/_cover/photos/desk-forest.webp',
    import.meta.url,
  ),
).toString('base64');
const GRACE = { id: FIXTURES.plain, displayName: 'Grace Mbeki', email: 'grace.mbeki@example.org' };
// Days from today, by place in the crowded course. The first two have not completed it.
const DUE_IN: Readonly<Record<number, number>> = { 0: -4, 1: 19, 2: -4 };
const STAGES = [notOpened, opened, confirmed, completedEarlier];
const states = new Map<string, State>();

const idOf = (prefix: string, index: number): string =>
  `${prefix}-4444-4444-8444-${String(index).padStart(12, '0')}`;

function smallClasses(crowd: readonly Person[]): Enrolled[] {
  return seedCourses().flatMap((course, place) => {
    const [size, done] = SMALL_CLASSES[course.title] ?? [0, 0];
    return crowd.slice(0, size).map((person, index) => {
      const id = idOf('44444446', place * CROWD + index);
      const row = enrolled(course.id, person, id);
      return index < done ? confirmed(row) : row;
    });
  });
}

/** Grace is part way through a video and opened a link; the crowded course has more than one page. */
function seedEnrolments(token: string): Enrolled[] {
  const crowd = peopleNow(token).slice(-CROWD);
  return [
    watched(enrolled(COURSES.watched, GRACE, idOf('44444444', 1)), 0.34),
    opened(enrolled(COURSES.link, GRACE, idOf('44444444', 0))),
    ...crowd.map((person, index) => {
      const row = enrolled(COURSES.crowded, person, idOf('44444445', index));
      const days = DUE_IN[index];
      row.ownDueAt = days === undefined ? null : daysFromNow(days);
      return STAGES[index % STAGES.length]?.(row) ?? row;
    }),
    ...smallClasses(crowd),
    ...teamClasses(token),
  ];
}

function stateFor(token: string): State {
  const known = states.get(token);
  if (known) {
    return known;
  }
  const fresh: State = {
    courses: seedCourses(),
    deleted: [],
    made: new Set(),
    enrolments: seedEnrolments(token),
    rules: [],
    byRule: new Set(),
    byList: new Set(),
    removalReviews: new Map(),
    failure: null,
    refuseNext: false,
    breakNext: false,
    refuseModules: false,
    tooMany: false,
    loseNext: false,
    imports: new Map(),
    pictures: new Map(),
    making: new Map(),
    previews: new Map(),
    log: [],
  };
  states.set(token, fresh);
  return fresh;
}

countUses('rules', (token, unitId) => {
  const targets = stateFor(token).rules.map(({ target }) => target);
  return targets.filter((target) => target.kind === 'unit' && target.orgUnitId === unitId).length;
});

const ok = (body: unknown, status = 200): Answer => ({ status, body });

/** One page. The cursor is the place to start from, written so a page cannot read meaning in it. */
export function pageOf<Item>(items: readonly Item[], query: URLSearchParams): Answer {
  const limit = Number(query.get('limit') ?? DEFAULT_LIMIT);
  const cursor = query.get('cursor');
  const start = cursor === null ? 0 : Number(Buffer.from(cursor, 'base64url').toString('utf8'));
  if (!Number.isInteger(start)) {
    return failure('validation_failed', [{ path: 'query.cursor', message: 'mock: bad cursor' }]);
  }
  const end = start + limit;
  const nextCursor = end < items.length ? Buffer.from(String(end)).toString('base64url') : null;
  const total = query.get('total') === 'true' ? items.length : undefined;
  return ok({ items: items.slice(start, end), nextCursor, total });
}

/** `single=true`: only courses that open one thing of their own. `false`: only the others. */
function listed({ token, state, query }: Call): Course[] {
  const single = query.get('single');
  return state.courses.filter(
    ({ id, content }) =>
      single === null || String(content !== null && !isDivided(token, id)) === single,
  );
}

function matchesCategory(value: string | null, category: string | null, nested: boolean): boolean {
  if (category === null) {
    return true;
  }
  if (category === '') {
    return value === null;
  }
  const name = value?.toLowerCase();
  return name === category || (nested && name?.startsWith(category + ' / ') === true);
}

function found(call: Call): Course[] {
  const { query } = call;
  const search = query.get('search')?.toLowerCase() ?? '';
  const published = query.get('published');
  const kind = query.get('kind');
  const category = query.get('category')?.toLowerCase() ?? null;
  const nested = query.get('includeSubcategories') === 'true';
  const isMine = query.get('mine') === 'true';
  return listed(call)
    .filter(({ id }) => !isMine || call.state.made.has(id))
    .filter(
      (course) =>
        course.title.toLowerCase().includes(search) &&
        (published === null || String(course.published) === published) &&
        (kind === null || course.content?.kind === kind) &&
        matchesCategory(course.category, category, nested),
    )
    .sort((one, other) => one.title.localeCompare(other.title));
}

function withCourse(call: Call, id: string | undefined, run: (course: Course) => Answer): Answer {
  const course = call.state.courses.find((candidate) => candidate.id === id);
  return course ? run(course) : failure('not_found');
}

/** The course as it is stored now, for the upload routes that change it. */
export const coursesNow = (token: string): readonly Course[] => stateFor(token).courses;

export const courseNow = (token: string, id: string): Course | undefined =>
  stateFor(token).courses.find((course) => course.id === id);

/** In how many courses a video is a lesson. A deleted one keeps its modules, and does not count. */
const playedIn = (token: string, { content }: Course): number =>
  coursesPlaying(token, content).filter((id) => courseNow(token, id)).length;

// The courses that play an uploaded video are in the library too.
readUploadsWith((token) =>
  stateFor(token)
    .courses.filter(({ content }) => content?.kind === 'video' && content.file)
    .map((course) => ({ course, usedInCourses: playedIn(token, course) })),
);

const isStarted = ({ state }: Call, { id }: Course): boolean =>
  state.enrolments.some((row) => row.courseId === id && row.attempt !== null);

/** A chosen photo or address takes the place of any other picture, as in the real API. */
function onePicture({ thumbnailUrl, coverPhoto }: Partial<Course>): Partial<Course> {
  const none = { thumbnailUrl: null, coverPhoto: null, coverVersion: null };
  if (coverPhoto) {
    return { ...none, coverPhoto };
  }
  return thumbnailUrl ? { ...none, thumbnailUrl } : {};
}

export const coverOf = ({ coverPhoto, coverVersion }: Course): CourseCover => ({
  coverPhoto,
  coverVersion,
});

function readPicture({ state }: Call, { id, coverVersion }: Course): Answer {
  const picture = state.pictures.get(id);
  return picture && coverVersion !== null ? ok(picture) : failure('not_found');
}

const savePicture = (call: Call, course: Course): Answer =>
  storePicture(call, course, call.body as unknown as PictureBody);

function storePicture({ token, state }: Call, course: Course, picture: PictureBody): Answer {
  const { contentType, data } = picture;
  const version = randomUUID();
  state.pictures.set(course.id, { version, contentType, data });
  const cover = { thumbnailUrl: null, coverPhoto: null, coverVersion: version };
  return ok(counted(token, Object.assign(course, cover)));
}

/** Where a made picture stands. The third time it is asked about, it is there. */
function readMaking(call: Call, course: Course): Answer {
  const { token, state } = call;
  const available = hasOpenAiKey(token);
  const orderId = call.query.get('orderId');
  if (orderId) {
    const order = state.previews.get(orderId);
    if (!order || order.courseId !== course.id) {
      return ok({ available, state: 'none', problem: null });
    }
    order.asks += 1;
    return order.asks > ASKS_BEFORE_MADE
      ? ok({
          available,
          state: 'made',
          problem: null,
          preview: { contentType: 'image/webp', data: MADE },
        })
      : ok({ available, state: 'making', problem: null });
  }
  const asks = state.making.get(course.id);
  if (asks === undefined) {
    return ok({ available, state: course.coverVersion ? 'made' : 'none', problem: null });
  }
  if (asks < ASKS_BEFORE_MADE) {
    state.making.set(course.id, asks + 1);
    return ok({ available, state: 'making', problem: null });
  }
  state.making.delete(course.id);
  storePicture(call, course, { contentType: 'image/webp', data: MADE });
  return ok({ available, state: 'made', problem: null });
}

/** Calls nobody: the picture it "makes" is one of the default photos. */
function startMaking({ token, state }: Call, course: Course): Answer {
  if (!hasOpenAiKey(token)) {
    return ok({ available: false, state: 'failed', problem: 'not_set_up' });
  }
  const orderId = randomUUID();
  state.previews.set(orderId, { courseId: course.id, asks: 0 });
  return ok({ available: true, state: 'making', problem: null, orderId });
}

const contentAfter = ({ content }: Course, sent: Pick<Call['body'], 'content'>) =>
  sent.content === undefined ? content : stored(sent.content, content);

function change(call: Call, course: Course): Answer {
  const refused =
    changedMeanwhile(course, call.body) ??
    categoryRefused(call.state.courses, call.body.category, course);
  if (refused) {
    return refused;
  }
  const {
    was: _,
    wasPublished,
    ...body
  } = call.body as Call['body'] & SeenBefore & { wasPublished?: boolean };
  const next = {
    ...course,
    ...body,
    ...onePicture(body),
    content: contentAfter(course, body),
    updatedAt: new Date().toISOString(),
  };
  const kindFixed = isStarted(call, course) && next.content?.kind !== course.content?.kind;
  if (kindFixed || (course.published && !canOpen(call.token, next))) {
    return failure('conflict');
  }
  if (goesLiveUnseen(course, next, wasPublished)) {
    return publishedMeanwhile();
  }
  return ok(counted(call.token, Object.assign(course, next)));
}

type AfterDelete = (token: string, id: string) => void;
let afterDelete: AfterDelete | undefined;
/** What else goes with a course. The uploads read this file, so it cannot read theirs. */
export const whenDeleted = (run: AfterDelete): void => void (afterDelete = run);

/** As in the real API: a course that anyone was ever enrolled in stays, also after they left it. */
function deleteCourse({ token, state }: Call, course: Course): Answer {
  const { id } = course;
  if (state.enrolments.some((row) => row.courseId === id)) {
    return failure('conflict');
  }
  const rules = state.rules.filter((rule) => rule.courseId === id).length;
  state.deleted.unshift(deletedOf(counted(token, course), rules));
  state.rules = state.rules.filter((rule) => rule.courseId !== id);
  state.courses = state.courses.filter((one) => one.id !== id);
  afterDelete?.(token, id);
  return ok({ id });
}

function setPublished({ token, body }: Call, course: Course, published: boolean): Answer {
  const unseen = published ? publishedUnseen(token, course, body) : null;
  if (unseen) {
    return unseen;
  }
  return published && !canOpen(token, course)
    ? failure('conflict')
    : ok(counted(token, Object.assign(course, { published })));
}

const bookOf = ({ token, state }: Call): RuleBook => ({ token, ...state });

const enrolmentOf = ({
  enrolmentId,
  attempt: _attempt,
  scores: _scores,
  displayName: _name,
  email: _email,
  dueAt: _dueAt,
  overdue: _overdue,
  completionMark: _mark,
  ...row
}: Enrolled) => ({ id: enrolmentId, ...row }) satisfies Enrolment;

const rowOf = ({ state }: Call, course: Course, userId: string | undefined) =>
  state.enrolments.find((row) => row.courseId === course.id && row.userId === userId);

const shown = (call: Call, row: Enrolled): Enrolled =>
  withDue(bookOf(call), call.state.courses, row);

/** How the next request fails: a clear no, or an answer that leaves open whether it was saved. */
const ONCE = {
  refuseNext: 'conflict',
  breakNext: 'internal',
  refuseModules: 'internal',
} as const satisfies Partial<Record<keyof State, SentCode>>;

function refusedOnce(state: State, what: keyof typeof ONCE): Answer | null {
  if (!state[what]) {
    return null;
  }
  state[what] = false;
  return failure(ONCE[what]);
}

/** As the API says it: nothing changes for who was enrolled by hand with this due date already. */
const changes = (call: Call, row: Enrolled, dueAt: Enrolled['ownDueAt']): boolean =>
  row.removedAt !== null || call.state.byRule.has(row.enrolmentId) || dueAt !== row.ownDueAt;

function enrol(call: Call, course: Course, userId: string | undefined): Answer {
  const { due } = call.body;
  const known = rowOf(call, course, userId);
  const person = peopleNow(call.token).find((candidate) => candidate.id === userId);
  if (!person) {
    return failure('not_found');
  }
  if (person.status === 'deactivated') {
    return failure('conflict');
  }
  const problem = dueRefused(known, call.body);
  if (problem) {
    return problem;
  }
  const row = known ?? enrolled(course.id, person, randomUUID());
  if (!known) {
    call.state.enrolments.push(row);
  }
  const dueAt = due ? ownDueOf(due) : row.ownDueAt;
  const changed = !known || changes(call, row, dueAt);
  if (row.removedAt !== null || call.state.byRule.has(row.enrolmentId)) {
    call.state.removalReviews.delete(row.enrolmentId);
  }
  row.removedAt = null;
  row.ownDueAt = dueAt;
  call.state.byRule.delete(row.enrolmentId);
  return ok({ ...enrolmentOf(shown(call, row)), changed });
}

function removalReview(state: State, enrolmentId: string): string {
  const known = state.removalReviews.get(enrolmentId);
  if (known !== undefined) {
    return known;
  }
  const review = randomBytes(32).toString('hex');
  state.removalReviews.set(enrolmentId, review);
  return review;
}

function remove(call: Call, course: Course, userId: string | undefined): Answer {
  const parsed = RemoveEnrolmentQuery.safeParse({ review: call.query.get('review') ?? undefined });
  const detail = { path: ENROLMENT_REVIEW_CHANGED, message: 'Review the learner again.' };
  if (!parsed.success) {
    return failure('validation_failed', [detail]);
  }
  const row = rowOf(call, course, userId);
  if (!row) {
    return failure('not_found');
  }
  if (row.removedAt === null) {
    const { review } = parsed.data;
    if (review !== undefined && review !== removalReview(call.state, row.enrolmentId)) {
      return failure('conflict', [detail]);
    }
    removeOwn(bookOf(call), row);
    call.state.byList.delete(row.enrolmentId);
    call.state.removalReviews.delete(row.enrolmentId);
  }
  return ok(enrolmentOf(shown(call, row)));
}

function redate(call: Call, course: Course, userId: string | undefined): Answer {
  const row = rowOf(call, course, userId);
  const refused = changeDates(bookOf(call), row, call.body);
  return refused || !row ? (refused ?? failure('not_found')) : ok(enrolmentOf(shown(call, row)));
}

/** A change of the mark on one enrolment, and the enrolment after it. */
const marking =
  <Sent>(change: (row: Enrolled | undefined, body: Sent) => Answer | null) =>
  (call: Call, [id, userId]: string[]): Answer =>
    withCourse(call, id, (course) => {
      const row = rowOf(call, course, userId);
      const refused = change(row, call.body as unknown as Sent);
      return refused || !row
        ? (refused ?? failure('not_found'))
        : ok(enrolmentOf(shown(call, row)));
    });

function newCourse(body: Call['body']): Course {
  const now = new Date().toISOString();
  return {
    id: randomUUID(),
    title: body.title ?? '',
    description: body.description ?? null,
    objectives: body.objectives ?? [],
    category: body.category ?? null,
    published: false,
    content: stored(body.content),
    thumbnailUrl: body.thumbnailUrl ?? null,
    coverPhoto: body.coverPhoto ?? null,
    coverVersion: null,
    createdAt: now,
    updatedAt: now,
  };
}

function draftIn(state: State, body: Call['body']): Course {
  const course = newCourse(body);
  state.courses.push(course);
  state.made.add(course.id);
  return course;
}

// The course each key made, so that a try sent again makes no second one.
const coursesMade = new Map<string, string>();

/** As the API: a try sent again writes nothing and answers the course as it is. */
function sentAgain(state: State, id: string): Answer {
  const course = state.courses.find((known) => known.id === id);
  return course ? ok(course, CREATED) : failure('conflict');
}

function create({ token, state, body }: Call): Answer {
  const { key } = body as { key?: string };
  const asked = key && `${token} ${key}`;
  const before = asked ? coursesMade.get(asked) : undefined;
  if (before) {
    return sentAgain(state, before);
  }
  // Only a course that is new is counted: a try sent again writes nothing.
  const refused = categoryRefused(state.courses, body.category);
  if (refused) {
    return refused;
  }
  const course = draftIn(state, body);
  if (asked) {
    coursesMade.set(asked, course.id);
  }
  if (body.coverIsDefault && wantsPictures(token)) {
    state.making.set(course.id, 0);
  }
  return ok(course, CREATED);
}

/** A draft of a company, made from outside of these routes. */
export const draftNow = (token: string, body: Partial<Course>): Course =>
  draftIn(stateFor(token), body);

// The copy each key made, so that asking again with it makes no second one.
const copiesMade = new Map<string, Course>();

/** A draft with the same words, picture and modules, under ids of its own. */
function copyCourse(call: Call, course: Course): Answer {
  const { token, state } = call;
  const { key, forNewPeople = false } = call.body as CopyCourseBody;
  const asked = key && `${token} ${course.id} ${key} ${forNewPeople}`;
  const before = asked ? copiesMade.get(asked) : undefined;
  if (before) {
    return ok(counted(token, before), CREATED);
  }
  const made = create({ ...call, body: { ...course, content: undefined } }).body as Course;
  const copy = Object.assign(made, { title: `Copy of ${course.title}`, content: course.content });
  if (forNewPeople) {
    copy.category = null;
  }
  const picture = state.pictures.get(course.id);
  if (picture) {
    const version = randomUUID();
    state.pictures.set(copy.id, { ...picture, version });
    copy.coverVersion = version;
  }
  copyModules(token, course, copy);
  if (asked) {
    copiesMade.set(asked, copy);
  }
  return ok(counted(token, copy), CREATED);
}

const SAMPLE_TITLE = 'A short welcome';

/** One sample course, however often it is asked for. */
function addSample(call: Call): Answer {
  const known = call.state.courses.find(({ title }) => title === SAMPLE_TITLE);
  if (known) {
    return ok(counted(call.token, known));
  }
  const url = 'http://localhost/entry/sample.html';
  const content = { kind: 'link', url, completionRule: 'on_open' } as const;
  const made = create({ ...call, body: { title: SAMPLE_TITLE } });
  const { id } = made.body as Course;
  const course = call.state.courses.find((one) => one.id === id)!;
  const modules = [{ title: 'Start here', items: [{ title: 'A quick look around', content }] }];
  saveModules(call.token, course, false, { revision: 0, modules });
  return ok(counted(call.token, Object.assign(course, { published: true })));
}

const titlesOf = ({ state }: Call): string[] => state.courses.map(({ title }) => title);

/** Null when the answer is to be lost: the courses are there all the same. */
function importFile(call: Call): Answer | null {
  const { token, state, query, text = '' } = call;
  const make = ({ modules, ...body }: GivenCourse): void => {
    const { id } = create({ ...call, body }).body as Course;
    const course = state.courses.find((one) => one.id === id)!;
    saveModules(token, course, false, { revision: 0, modules });
  };
  const given = { text, titles: titlesOf(call), query, sent: state.imports, make };
  const answer = importSpreadsheet(given);
  const isLost = state.loseNext;
  state.loseNext = false;
  return isLost ? null : answer;
}

/** What a file of assignments is held against. */
const fileCall = (call: Call): FileCall => ({
  text: call.text ?? '',
  courseEmails: false,
  people: peopleNow(call.token),
  courses: call.state.courses,
  rowOf: (course, userId) => {
    const row = rowOf(call, course, userId);
    return row && shown(call, row);
  },
});

interface Given {
  person: Person;
  course: Course;
}

/** Enrolls one person by hand, or takes them back, with these days. */
function assign(
  call: Call,
  { person, course }: Given,
  ownDueAt: string | null,
  endsAt: string | null,
): Enrolled {
  const { state } = call;
  const row = rowOf(call, course, person.id) ?? enrolled(course.id, person, randomUUID());
  if (!state.enrolments.includes(row)) {
    state.enrolments.push(row);
  }
  if (row.removedAt !== null || state.byRule.has(row.enrolmentId)) {
    state.removalReviews.delete(row.enrolmentId);
  }
  Object.assign(row, { removedAt: null, byHand: true, ownDueAt, endsAt });
  state.byRule.delete(row.enrolmentId);
  state.byList.delete(row.enrolmentId);
  return row;
}

/** Every course for every person, unless the next enrollment is to be refused or to end unclear. */
function giveCourses(call: Call): Answer {
  const { state, body } = call;
  const refused = refusedOnce(state, 'refuseNext');
  if (refused) {
    return refused;
  }
  const answer = saveGiveCourses(body, fileCall(call), (given, due) =>
    assign(call, given, due ? ownDueOf(due) : null, null),
  );
  return refusedOnce(state, 'breakNext') ?? answer;
}

const listCall = (call: Call): ListCall => ({
  ...fileCall(call),
  isByList: ({ enrolmentId }) => call.state.byList.has(enrolmentId),
});

/** What a list of another system changes: what it gives it may take away, and nothing else. */
const changeByList = (call: Call): Answer =>
  saveList({
    ...listCall(call),
    seen: call.query.get('seen'),
    give: (person, course) => {
      const row = assign(call, { person, course }, null, null);
      call.state.byList.add(row.enrolmentId);
    },
    take: (person, course) => {
      const row = rowOf(call, course, person.id);
      if (row) {
        removeOwn(bookOf(call), row);
        call.state.byList.delete(row.enrolmentId);
      }
    },
  });

/** Null when the answer is to be lost: the courses are assigned all the same. */
function assignFile(call: Call): Answer | null {
  const { state, query } = call;
  const answer = saveAssignFile({
    ...fileCall(call),
    seen: query.get('seen'),
    assign: ({ person, course, due, ends }) =>
      assign(call, { person, course }, due && endOfDay(due), ends && endOfDay(ends)),
  });
  const isLost = state.loseNext;
  state.loseNext = false;
  return isLost ? null : answer;
}

const SECTION = 4;

/** Every category by name with its first courses; those without one last. */
function byCategory(call: Call): Answer {
  const courses = listed(call);
  // As the API does: `Sales` and `sales` are one category.
  const same = (category: string | null) => category?.toLowerCase() ?? null;
  const named = new Map(courses.map((course) => [same(course.category), course.category]));
  const names = [...named.values()].sort((a, b) =>
    a === null || b === null ? Number(a === null) - Number(b === null) : a.localeCompare(b),
  );
  const items = names.map((category) => {
    const all = courses
      .filter((course) => same(course.category) === same(category))
      .sort((a, b) => a.title.toLowerCase().localeCompare(b.title.toLowerCase()));
    return {
      category,
      count: all.length,
      courses: all.slice(0, SECTION).map((course) => counted(call.token, course)),
    };
  });
  return ok({ items });
}

const ONE = String.raw`\/courses\/([^/]+)`;
const RULES = String.raw`${ONE}\/enrolment-rules`;
const MARK = String.raw`${ONE}\/enrolments\/([^/]+)\/completion`;
const LESSON_MARK = String.raw`${ONE}\/enrolments\/([^/]+)\/lessons\/([^/]+)\/completion`;
const DUE_DATES = String.raw`${ONE}\/due-dates`;
const at = (path: string): RegExp => new RegExp(`^${path}$`);
const MANAGE: Permission = 'courses.manage';
const ENROL: Permission = 'enrolments.manage';
const REPORT: Permission = 'progress.read';

/**
 * The courses one person was given, each with how far they are. Typed as the API answers it: with
 * a field missing, the person's page can only say that the courses could not be loaded.
 */
function coursesOf(call: Call, personId: string | undefined): PersonCourse[] {
  return call.state.enrolments
    .filter((row) => row.userId === personId)
    .map((row) => shown(call, row))
    .flatMap(({ byHand: _byHand, ownDueAt: _own, ...row }) => [row])
    .flatMap(({ userId: _userId, displayName: _name, email: _email, courseId, ...row }) => {
      const course = call.state.courses.find(({ id }) => id === courseId);
      return course === undefined
        ? []
        : [
            {
              ...row,
              course: {
                id: course.id,
                title: course.title,
                published: course.published,
                ...coverOf(course),
              },
            },
          ];
    });
}

const idsOf = (people: readonly Person[] | null): ReadonlySet<string> | null =>
  people && new Set(people.map((person) => person.id));

/** The enrollments the caller may read about. */
const seen = ({ mine, state }: Call): Enrolled[] =>
  state.enrolments.filter((row) => mine === null || mine.has(row.userId));

/** The courses the caller may report on: all, or those their people are or were enrolled in. */
const reportable = (call: Call): Course[] =>
  found(call).filter(
    ({ id }) => call.mine === null || seen(call).some((row) => row.courseId === id),
  );

const seesUnit = ({ token }: Call, unit: string | null): boolean =>
  unit === null || findUnit(treeNow(token), progressReach(token) ?? [], unit) !== null;

type Give = (rows: Enrolled[]) => Answer;

/** The learners of a course the caller may see and the filters leave, as `give` has them. */
function learnersOf(call: Call, course: Course, give: Give): Answer {
  const rows = seen(call).filter((row) => row.courseId === course.id);
  const isAmong = amongAsked(call.token, call.query, course.id);
  if ((call.mine !== null && rows.length === 0) || isAmong === null) {
    return failure('not_found');
  }
  const left = standing(
    rows.filter((row) => isAmong(row.userId)).map((row) => shown(call, row)),
    call.query,
  );
  return Array.isArray(left) ? give(left) : left;
}

/** Everyone a change of many due dates is about, as the lists show them. */
function manyOf(call: Call, course: Course, { who }: BulkDueCheckBody): Enrolled[] | Answer {
  const rows = call.state.enrolments
    .filter((row) => row.courseId === course.id)
    .map((row) => shown(call, row));
  if ('people' in who) {
    return rows.filter(({ userId }) => who.people.includes(userId));
  }
  const query = new URLSearchParams(Object.entries(who));
  const isAmong = amongAsked(call.token, query, course.id);
  return isAmong === null
    ? failure('not_found')
    : standing(
        rows.filter(({ userId }) => isAmong(userId)),
        query,
      );
}

const changingMany =
  <Sent extends BulkDueCheckBody>(change: (call: Call, rows: Enrolled[], sent: Sent) => Answer) =>
  (call: Call, [id]: string[]): Answer =>
    withCourse(call, id, (course) => {
      const sent = call.body as unknown as Sent;
      const rows = manyOf(call, course, sent);
      return Array.isArray(rows) ? change(call, rows, sent) : rows;
    });

const changeMany = changingMany((call, rows, sent: BulkDueBody) =>
  changeBulkDue(rows, sent, (enrolmentId, dueAt) => {
    const row = call.state.enrolments.find((one) => one.enrolmentId === enrolmentId);
    if (row) {
      row.ownDueAt = dueAt;
    }
  }),
);

/** Only whole courses have an attempt in these fixtures. Never copy one to every lesson. */
function lessonsOf(call: Call, course: Course, row: Enrolled): LessonHistory['items'] {
  const { modules } = readModules(call.token, course, isStarted(call, course));
  const attempt = isDivided(call.token, course.id) ? null : row.attempt;
  const dates = attempt && {
    startedAt: attempt.startedAt,
    lastActivityAt: attempt.lastActivityAt,
    completedAt: attempt.completedAt,
  };
  return modules.flatMap((part) =>
    part.items.map(({ id, title }) => {
      return { id, title, attempt: dates, mark: markedLesson(row, id) };
    }),
  );
}

function historyOf(call: Call, course: Course, userId: string | undefined): Answer {
  const row = seen(call).find((one) => one.courseId === course.id && one.userId === userId);
  return row
    ? ok({ items: lessonsOf(call, course, row) } satisfies LessonHistory)
    : failure('not_found');
}

const markingLesson =
  (change: (call: Call, course: Course, row: Enrolled, itemId: string | undefined) => Answer) =>
  (call: Call, [id, userId, itemId]: string[]): Answer =>
    withCourse(call, id, (course) => {
      const row = rowOf(call, course, userId);
      return row && row.removedAt === null
        ? change(call, course, row, itemId)
        : failure('not_found');
    });

const onePage =
  (call: Call): Give =>
  (rows) => {
    const manages = permissionsNow(call.token).includes(ENROL);
    return pageOf(
      rows.map(({ courseId: _courseId, ...row }) =>
        manages ? { ...row, removalReview: removalReview(call.state, row.enrolmentId) } : row,
      ),
      call.query,
    );
  };

/** What a file of scores is held against: the people of this course the caller sees. */
const gradeFile = (call: Call, id: string | undefined, run: (asked: GradeCall) => Answer): Answer =>
  withCourse(call, id, (course) =>
    learnersOf(call, course, (rows) =>
      run({
        ...{ token: call.token, courseId: course.id, rows },
        ...{ people: peopleNow(call.token), text: call.text ?? '' },
      }),
    ),
  );

/** The people of a course by name, each with their scores. */
function gradebook(call: Call, course: Course): Answer {
  const typed = call.query.get('search')?.toLowerCase() ?? '';
  return learnersOf(call, course, (rows) => {
    const { people, ...book } = gradebookOf(call.token, course.id, rows);
    const found = people
      .filter(({ displayName, email }) =>
        (displayName ?? email ?? '').toLowerCase().includes(typed),
      )
      .sort((one, two) => (one.displayName ?? '').localeCompare(two.displayName ?? ''));
    const { status, body } = pageOf(found, call.query);
    const { id, title } = course;
    return status === 200
      ? ok({ ...(body as object), ...book, course: { id, title } })
      : { status, body };
  });
}

/** Those of the unit the query names, or all of them. */
function inUnitAsked({ token, mine, query }: Call, rows: Enrolled[]): Enrolled[] {
  const unit = query.get('unit');
  if (unit === null) {
    return rows;
  }
  // Everyone's people are in no unit here, so one unit has every third of them. A manager's are.
  const asked = mine && idsOf(peopleOfUnits(token, unit));
  return rows.filter(({ userId }, at) => (asked ? asked.has(userId) : at % 3 === 0));
}

/** The learners of every course as a file. When there are too many, only the late ones fit. */
function learnersOfAll(call: Call): Answer {
  const { query, state } = call;
  if (!seesUnit(call, query.get('unit'))) {
    return failure('not_found');
  }
  if (state.tooMany && query.get('status') !== 'late') {
    return failure('query_too_broad');
  }
  const titles = new Map(state.courses.map(({ id, title }) => [id, title]));
  const listed = seen(call).filter(({ courseId }) => titles.has(courseId));
  const left = standing(
    inUnitAsked(call, listed).map((row) => shown(call, row)),
    query,
  );
  return Array.isArray(left) ? fileOfAll(left, ({ courseId }) => titles.get(courseId) ?? '') : left;
}

/** A course as the report lists it: who is enrolled now, without deactivated people. */
function reported(call: Call, course: Course): ReportCourse {
  const { token } = call;
  const { id, title, published } = course;
  const people = peopleNow(token);
  const isGone = (userId: string) =>
    people.some((person) => person.id === userId && person.status === 'deactivated');
  const rows = seen(call).filter(
    (row) => row.courseId === id && row.removedAt === null && !isGone(row.userId),
  );
  const here = inUnitAsked(call, rows);
  const completed = here.filter((row) => row.completedAt !== null).length;
  return { id, title, published, ...coverOf(course), learners: here.length, completed };
}

const ROUTES: readonly Route[] = [
  {
    method: 'GET',
    pattern: at('/courses'),
    access: MANAGE,
    run: (call) =>
      pageOf(
        found(call).map((course) => counted(call.token, course)),
        call.query,
      ),
  },
  { method: 'POST', pattern: at('/courses'), access: MANAGE, run: create },
  { method: 'POST', pattern: at('/courses/sample'), access: MANAGE, run: addSample },
  {
    method: 'POST',
    pattern: at('/courses/spreadsheet/check'),
    access: MANAGE,
    run: (call) => checkSpreadsheet(call.text ?? '', titlesOf(call)),
  },
  { method: 'POST', pattern: at('/courses/spreadsheet'), access: MANAGE, run: importFile },
  {
    method: 'POST',
    pattern: at('/enrolments/spreadsheet/check'),
    access: ENROL,
    run: (call) => checkAssignFile(fileCall(call)),
  },
  { method: 'POST', pattern: at('/enrolments/spreadsheet'), access: ENROL, run: assignFile },
  {
    method: 'POST',
    pattern: at('/enrolments/several/check'),
    access: ENROL,
    run: (call) => checkGiveCourses(call.body, fileCall(call)),
  },
  { method: 'POST', pattern: at('/enrolments/several'), access: ENROL, run: giveCourses },
  {
    method: 'POST',
    pattern: at('/enrolments/list/check'),
    access: ENROL,
    run: (call) => checkList(listCall(call)),
  },
  { method: 'POST', pattern: at('/enrolments/list'), access: ENROL, run: changeByList },
  { method: 'GET', pattern: at('/course-categories'), access: MANAGE, run: byCategory },
  {
    method: 'GET',
    pattern: at('/category-rules'),
    access: ENROL,
    run: (call) => listCategoryRules(bookOf(call)),
  },
  {
    method: 'POST',
    pattern: at('/category-rules/dry-run'),
    access: ENROL,
    run: (call) => countCategoryRule(bookOf(call), call.body),
  },
  {
    method: 'POST',
    pattern: at('/category-rules'),
    access: ENROL,
    run: (call) => createCategoryRule(bookOf(call), call.body),
  },
  {
    method: 'DELETE',
    pattern: at(String.raw`\/category-rules\/([^/]+)`),
    access: ENROL,
    run: (call, [id]) => deleteCategoryRule(bookOf(call), id),
  },
  {
    method: 'PATCH',
    pattern: at('/course-categories'),
    access: MANAGE,
    run: ({ state, body }) => renameCategory(state.courses, body as Partial<RenameCategoryBody>),
  },
  {
    method: 'GET',
    pattern: at(ONE),
    access: MANAGE,
    run: (call, [id]) => withCourse(call, id, (course) => ok(counted(call.token, course))),
  },
  {
    method: 'PATCH',
    pattern: at(ONE),
    access: MANAGE,
    run: (call, [id]) => withCourse(call, id, (course) => change(call, course)),
  },
  {
    method: 'DELETE',
    pattern: at(ONE),
    access: MANAGE,
    run: (call, [id]) =>
      withCourse(
        call,
        id,
        (course) => publishedSince(course, call.query) ?? deleteCourse(call, course),
      ),
  },
  {
    method: 'GET',
    pattern: at('/deleted-courses'),
    access: MANAGE,
    run: ({ state, query }) => pageOf(listDeleted(state.deleted, query.get('search')), query),
  },
  {
    method: 'POST',
    pattern: at('/deleted-courses/([^/]+)/restore'),
    access: MANAGE,
    run: ({ state, query }, [id]) => restoreDeleted(state, id, query.get('deletion')),
  },
  {
    method: 'DELETE',
    pattern: at('/deleted-courses/([^/]+)'),
    access: MANAGE,
    run: ({ state, query }, [id]) => dropDeleted(state, id, query.get('deletion')),
  },
  {
    method: 'GET',
    pattern: at(`${ONE}\\/picture`),
    access: MANAGE,
    run: (call, [id]) => withCourse(call, id, (course) => readPicture(call, course)),
  },
  {
    method: 'PUT',
    pattern: at(`${ONE}\\/picture`),
    access: MANAGE,
    run: (call, [id]) =>
      withCourse(
        call,
        id,
        (course) => publishedSince(course, call.query) ?? savePicture(call, course),
      ),
  },
  {
    method: 'GET',
    pattern: at(`${ONE}\\/picture\\/make`),
    access: MANAGE,
    run: (call, [id]) => withCourse(call, id, (course) => readMaking(call, course)),
  },
  {
    method: 'POST',
    pattern: at(`${ONE}\\/picture\\/make`),
    access: MANAGE,
    run: (call, [id]) => withCourse(call, id, (course) => startMaking(call, course)),
  },
  {
    method: 'GET',
    pattern: at(`${ONE}\\/modules`),
    access: MANAGE,
    run: (call, [id]) =>
      withCourse(
        call,
        id,
        (course) =>
          refusedOnce(call.state, 'refuseModules') ??
          ok(readModules(call.token, course, isStarted(call, course))),
      ),
  },
  {
    method: 'PUT',
    pattern: at(`${ONE}\\/modules`),
    access: MANAGE,
    run: (call, [id]) =>
      withCourse(call, id, (course) =>
        saveModules(call.token, course, isStarted(call, course), call.body),
      ),
  },
  {
    method: 'GET',
    pattern: at(`${ONE}\\/removed-items`),
    access: MANAGE,
    run: (call, [id]) =>
      withCourse(call, id, (course) => pageOf(listRemoved(call.token, course.id), call.query)),
  },
  {
    method: 'POST',
    pattern: at(`${ONE}\\/removed-items\\/([^/]+)\\/restore`),
    access: MANAGE,
    run: (call, [id, itemId]) =>
      withCourse(call, id, (course) =>
        restoreItem(call.token, course, {
          id: itemId,
          seen: call.query.get('removal'),
          wasPublished: call.query.get('wasPublished') === 'true',
        }),
      ),
  },
  {
    method: 'POST',
    pattern: at(`${ONE}\\/modules\\/([^/]+)\\/parts`),
    access: MANAGE,
    run: (call, [id, moduleId]) =>
      withCourse(call, id, (course) =>
        addCourseParts(call.token, { course, moduleId }, call.body, (from) =>
          courseNow(call.token, from),
        ),
      ),
  },
  {
    method: 'GET',
    pattern: at(`${ONE}/certificate-settings`),
    access: MANAGE,
    run: (call, [id]) => withCourse(call, id, () => readPolicy(call.token, id)),
  },
  {
    method: 'PUT',
    pattern: at(`${ONE}/certificate-settings`),
    access: MANAGE,
    run: (call, [id]) => withCourse(call, id, () => savePolicy(call.token, id, call.body)),
  },
  {
    method: 'GET',
    pattern: at(`${ONE}/grade-settings`),
    access: MANAGE,
    run: (call, [id]) => withCourse(call, id, () => readGrading(call.token, id)),
  },
  {
    method: 'PUT',
    pattern: at(`${ONE}/grade-settings`),
    access: MANAGE,
    run: (call, [id]) => withCourse(call, id, () => saveGrading(call.token, id, call.body)),
  },
  {
    method: 'GET',
    pattern: at('/assessment-skills'),
    access: MANAGE,
    run: listAssessmentSkills,
  },
  {
    method: 'GET',
    pattern: at(`${ONE}/skills`),
    access: MANAGE,
    run: (call, [id]) => withCourse(call, id, () => readSkillLinks(call.token, id)),
  },
  {
    method: 'PUT',
    pattern: at(`${ONE}/skills`),
    access: MANAGE,
    run: (call, [id]) => withCourse(call, id, () => saveSkillLinks(call.token, id, call.body)),
  },
  {
    method: 'POST',
    pattern: at(`${ONE}\\/copy`),
    access: MANAGE,
    run: (call, [id]) => withCourse(call, id, (course) => copyCourse(call, course)),
  },
  {
    method: 'POST',
    pattern: at(`${ONE}\\/(publish|unpublish)`),
    access: MANAGE,
    run: (call, [id, verb]) =>
      withCourse(call, id, (course) => setPublished(call, course, verb === 'publish')),
  },
  {
    method: 'PUT',
    pattern: at(`${ONE}\\/enrolments\\/([^/]+)`),
    access: ENROL,
    run: (call, [id, userId]) =>
      refusedOnce(call.state, 'refuseNext') ??
      refusedOnce(call.state, 'breakNext') ??
      withCourse(call, id, (course) => enrol(call, course, userId)),
  },
  {
    method: 'PATCH',
    pattern: at(`${ONE}\\/enrolments\\/([^/]+)`),
    access: ENROL,
    run: (call, [id, userId]) => withCourse(call, id, (course) => redate(call, course, userId)),
  },
  {
    method: 'DELETE',
    pattern: at(`${ONE}\\/enrolments\\/([^/]+)`),
    access: ENROL,
    run: (call, [id, userId]) => withCourse(call, id, (course) => remove(call, course, userId)),
  },
  { method: 'PUT', pattern: at(MARK), access: ENROL, run: marking(mark) },
  { method: 'DELETE', pattern: at(MARK), access: ENROL, run: marking(takeBack) },
  {
    method: 'PUT',
    pattern: at(LESSON_MARK),
    access: ENROL,
    run: markingLesson((call, course, row, itemId) => {
      const { reason } = call.body as unknown as MarkLessonBody;
      return markLesson(row, lessonsOf(call, course, row), itemId, reason);
    }),
  },
  {
    method: 'DELETE',
    pattern: at(LESSON_MARK),
    access: ENROL,
    run: markingLesson((call, _course, row, itemId) =>
      unmarkLesson(row, itemId, (call.body as unknown as UndoLessonBody).markId),
    ),
  },
  {
    method: 'POST',
    pattern: at(`${DUE_DATES}\\/check`),
    access: ENROL,
    run: changingMany((_call, rows, sent) => checkBulkDue(rows, sent)),
  },
  { method: 'POST', pattern: at(DUE_DATES), access: ENROL, run: changeMany },
  {
    method: 'GET',
    pattern: at(RULES),
    access: ENROL,
    run: (call, [id]) =>
      withCourse(call, id, () =>
        pageOf(
          call.state.rules.filter((rule) => rule.courseId === id),
          call.query,
        ),
      ),
  },
  {
    method: 'POST',
    pattern: at(`${RULES}\\/dry-run`),
    access: ENROL,
    run: (call, [id]) =>
      withCourse(call, id, (course) => dryRun(bookOf(call), course.id, call.body)),
  },
  {
    method: 'POST',
    pattern: at(RULES),
    access: ENROL,
    run: (call, [id]) =>
      withCourse(call, id, (course) => createRule(bookOf(call), course.id, call.body)),
  },
  {
    method: 'PATCH',
    pattern: at(`${RULES}\\/([^/]+)`),
    access: ENROL,
    run: (call, [id, ruleId]) =>
      withCourse(call, id, (course) => changeRuleDue(bookOf(call), course.id, ruleId, call.body)),
  },
  {
    method: 'DELETE',
    pattern: at(`${RULES}\\/([^/]+)`),
    access: ENROL,
    run: (call, [id, ruleId]) =>
      withCourse(call, id, (course) => deleteRule(bookOf(call), course.id, ruleId)),
  },
  {
    method: 'GET',
    pattern: at('/progress/courses'),
    access: REPORT,
    overUnits: true,
    run: (call) =>
      seesUnit(call, call.query.get('unit'))
        ? pageOf(
            reportable(call).map((course) => reported(call, course)),
            call.query,
          )
        : failure('not_found'),
  },
  {
    method: 'GET',
    pattern: at('/progress/learners/export'),
    access: REPORT,
    overUnits: true,
    run: learnersOfAll,
  },
  {
    method: 'GET',
    pattern: at('/progress/people/([^/]+)/courses'),
    access: REPORT,
    run: (call, [id]) => pageOf(coursesOf(call, id), call.query),
  },
  {
    method: 'GET',
    pattern: at('/progress/people/([^/]+)/prior-learning'),
    access: REPORT,
    run: (call, [id]) => listTheirs(call.token, id),
  },
  {
    method: 'POST',
    pattern: at('/progress/people/([^/]+)/prior-learning/([^/]+)/review'),
    access: REPORT,
    run: (call, [id, one]) => reviewTheirs(call.token, [id, one], call.body),
  },
  {
    method: 'GET',
    pattern: at('/progress/people/([^/]+)/skill-evidence'),
    access: REPORT,
    run: (call, [id]) => skillEvidence(call.token, coursesOf(call, id)),
  },
  {
    method: 'GET',
    pattern: at('/progress/people/([^/]+)/skill-plans'),
    access: REPORT,
    run: (call, [id]) => listPlans(call.token, id),
  },
  {
    method: 'GET',
    pattern: at('/progress/people/([^/]+)/skill-plans/([^/]+)'),
    access: REPORT,
    run: (call, [id, skillId]) => readPlan(call.token, id, skillId),
  },
  {
    method: 'POST',
    pattern: at('/progress/people/([^/]+)/skill-plans/([^/]+)'),
    access: REPORT,
    run: (call, [id, skillId]) => stepInPlan(call.token, [id, skillId], call.body),
  },
  {
    method: 'GET',
    pattern: at(`\\/progress${ONE}\\/learners`),
    access: REPORT,
    overUnits: true,
    run: (call, [id]) => withCourse(call, id, (course) => learnersOf(call, course, onePage(call))),
  },
  {
    method: 'GET',
    pattern: at(`/progress${ONE}/gradebook`),
    access: REPORT,
    overUnits: true,
    run: (call, [id]) => withCourse(call, id, (course) => gradebook(call, course)),
  },
  {
    method: 'GET',
    pattern: at(`/progress${ONE}/gradebook/([^/]+)/lessons/([^/]+)`),
    access: REPORT,
    overUnits: true,
    run: (call, [courseId, userId, lessonId]) =>
      withCourse(call, courseId, (course) =>
        learnersOf(call, course, (rows) =>
          readLessonGrade({ token: call.token, courseId, userId, lessonId, rows }),
        ),
      ),
  },
  {
    method: 'POST',
    pattern: at(`/progress${ONE}/gradebook/([^/]+)/lessons/([^/]+)/corrections`),
    access: REPORT,
    overUnits: true,
    run: (call, [courseId, userId, lessonId]) =>
      withCourse(call, courseId, (course) =>
        learnersOf(call, course, (rows) =>
          correctLessonGrade({ token: call.token, courseId, userId, lessonId, rows }, call.body),
        ),
      ),
  },
  {
    method: 'POST',
    pattern: at(`/progress${ONE}/gradebook/spreadsheet/check`),
    access: REPORT,
    overUnits: true,
    run: (call, [id]) => gradeFile(call, id, checkGradeFile),
  },
  {
    method: 'POST',
    pattern: at(`/progress${ONE}/gradebook/spreadsheet`),
    access: REPORT,
    overUnits: true,
    run: (call, [id]) =>
      gradeFile(call, id, (asked) => saveGradeFile(asked, call.query.get('seen'))),
  },
  {
    method: 'GET',
    pattern: at(`/progress${ONE}/gradebook/export`),
    access: REPORT,
    overUnits: true,
    run: (call, [id]) =>
      withCourse(call, id, (course) =>
        learnersOf(call, course, (rows) => gradebookFile(call.token, id, rows)),
      ),
  },
  {
    method: 'GET',
    pattern: at(`/progress${ONE}/learners/([^/]+)/lessons`),
    access: REPORT,
    overUnits: true,
    run: (call, [id, userId]) => withCourse(call, id, (course) => historyOf(call, course, userId)),
  },
  {
    method: 'GET',
    pattern: at(`\\/progress${ONE}\\/learners\\/export`),
    access: REPORT,
    overUnits: true,
    run: (call, [id]) =>
      call.state.tooMany
        ? failure('query_too_broad')
        : withCourse(call, id, (course) => learnersOf(call, course, fileOf)),
  },
];

const FAILED: Record<'broken' | 'forbidden', SentCode> = {
  broken: 'internal',
  forbidden: 'forbidden',
};

/** Who is in one course now. */
export const enrolledNow = (token: string, courseId: string): Enrolled[] =>
  stateFor(token).enrolments.filter((row) => row.courseId === courseId && row.removedAt === null);

/** The enrollments of the people in a manager's units, or in one of them. None is removed. */
export function teamEnrolments(token: string, unit?: string): Enrolled[] {
  const mine = idsOf(peopleOfUnits(token, unit));
  return stateFor(token).enrolments.filter((row) => mine?.has(row.userId));
}

/** Everyone's enrollments for who reads the whole organization, else those of their own people. */
export const enrolmentsSeen = (token: string): Enrolled[] =>
  progressReach(token) === 'all' ? stateFor(token).enrolments : teamEnrolments(token);

/** Who has each course now and by when, for the people the caller reads about or one unit of them. */
export function dueNow(token: string, unit?: string): { row: Enrolled; title: string }[] {
  const state = stateFor(token);
  const among = idsOf(peopleOfUnits(token, unit));
  const titles = new Map(state.courses.map(({ id, title }) => [id, title]));
  return state.enrolments
    .filter((row) => among === null || among.has(row.userId))
    .map((row) => withDue({ token, ...state }, state.courses, row))
    .flatMap((row) => {
      const title = titles.get(row.courseId);
      return title === undefined ? [] : [{ row, title }];
    });
}

readLearningWith((token, personId) => {
  const mine = idsOf(peopleOfUnits(token));
  const isSeen = progressReach(token) === 'all' || (mine?.has(personId) ?? false);
  const state = stateFor(token);
  const call: Call = { token, mine, state, query: new URLSearchParams(), body: {} };
  return isSeen ? learningIn(coursesOf(call, personId)) : null;
});

/** Enrolments that stand in published courses, and how many are completed, as the overview says. */
export function completionNow(token: string): { enrolments: number; completed: number } {
  const state = stateFor(token);
  const call: Call = { token, mine: null, state, query: new URLSearchParams(), body: {} };
  const rows = state.courses
    .filter((course) => course.published)
    .map((course) => reported(call, course));
  const total = (of: (row: ReportCourse) => number) => rows.reduce((sum, row) => sum + of(row), 0);
  return { enrolments: total((row) => row.learners), completed: total((row) => row.completed) };
}

/** The failure a test asked for, for the other route the Analytics page reads. */
export function courseFailureNow(token: string): Answer | null {
  const mode = stateFor(token).failure;
  return mode === null || mode === 'down' ? null : failure(FAILED[mode]);
}

/** Whose rows a caller gets from a route: everyone's, those of their units, or null for none. */
function reachOf(token: string, { access, overUnits }: Route): Pick<Call, 'mine'> | null {
  if (permissionsNow(token).includes(access)) {
    return { mine: null };
  }
  const mine = overUnits ? idsOf(peopleOfUnits(token)) : null;
  return mine && { mine };
}

async function given(req: IncomingMessage): Promise<Pick<Call, 'body' | 'text'>> {
  const type = req.headers['content-type'];
  return type === IMPORT_MEDIA_TYPE || type === ENROLMENT_LIST_TYPE
    ? { body: {}, text: await readText(req) }
    : { body: (await readJson(req)) as Partial<Course> };
}

async function answer(req: IncomingMessage, url: URL): Promise<Answer | null> {
  const caller = whoCalls(req);
  if ('status' in caller) {
    return personaFailure(caller);
  }
  const { token } = caller;
  const state = stateFor(token);
  state.log.push(`${req.method} ${url.pathname}${url.search}`);
  if (state.failure !== null) {
    return state.failure === 'down' ? null : failure(FAILED[state.failure]);
  }
  for (const route of ROUTES) {
    const parts = route.method === req.method ? route.pattern.exec(url.pathname) : null;
    if (parts) {
      const reach = reachOf(token, route);
      if (reach === null) {
        return failure('forbidden');
      }
      const call = { token, ...reach, state, query: url.searchParams, ...(await given(req)) };
      return route.run(call, parts.slice(1));
    }
  }
  return failure('not_found');
}

/** Behind the back of the page: a course that is gone, or a deleted one that is older or gone. */
function takeAway(
  state: State,
  command: Extract<CoursesControl, { op: 'delete' | 'deleted' }>,
): void {
  const { id } = command;
  if (command.op === 'delete') {
    state.courses = state.courses.filter((course) => course.id !== id);
  } else {
    state.deleted = withDeleted(state.deleted, id, command);
  }
}

/** The commands that only turn something on. */
const SWITCHES = {
  too_many: 'tooMany',
  refuse_enrolment: 'refuseNext',
  break_enrolment: 'breakNext',
  refuse_modules: 'refuseModules',
  lose_import: 'loseNext',
} as const;

const isSwitch = (
  command: CoursesControl,
): command is Extract<CoursesControl, { op: keyof typeof SWITCHES }> => command.op in SWITCHES;

/** The commands that file courses under categories. */
const FILINGS = {
  file: fileCourses,
  fill_categories: (courses: Course[]): void => {
    const filling = categoriesToFill(courses);
    courses.push(...filling.map((category) => newCourse({ title: category, category })));
  },
} as const;

const isFiling = (
  command: CoursesControl,
): command is Extract<CoursesControl, { op: keyof typeof FILINGS }> => command.op in FILINGS;

type CourseCommand = Extract<CoursesControl, { op: 'add_module' | 'replace_file' }>;

/** Someone else changes one course. */
function changeBehind(token: string, command: CourseCommand): void {
  const course = courseNow(token, command.id);
  if (!course) {
    return;
  }
  if (command.op === 'add_module') {
    addModuleBehind(token, course, command.title);
  } else if (course.content?.kind === 'video' && course.content.file) {
    const file = { ...course.content.file, videoId: randomUUID(), fileName: command.fileName };
    const updatedAt = new Date().toISOString();
    Object.assign(course, { content: { ...course.content, file }, updatedAt });
  }
}

async function answerControl(req: IncomingMessage, url: URL): Promise<Answer> {
  const token = url.searchParams.get('token') ?? '';
  const state = stateFor(token);
  if (url.pathname === LOG_PATH) {
    return ok({ log: state.log });
  }
  const command = (await readJson(req)) as CoursesControl;
  if (command.op === 'fail') {
    state.failure = command.mode;
  } else if (isSwitch(command)) {
    state[SWITCHES[command.op]] = true;
  } else if (isFiling(command)) {
    FILINGS[command.op](state.courses);
  } else if (command.op === 'draft') {
    state.courses.push({ ...newCourse({ title: command.title }), id: command.id });
  } else if (command.op === 'score') {
    state.enrolments.push(...scoredClasses([GRACE, ...peopleNow(token).slice(-CROWD)]));
  } else if (command.op === 'add_module' || command.op === 'replace_file') {
    changeBehind(token, command);
  } else {
    takeAway(state, command);
  }
  return ok({ status: 'ok' });
}

export const isCoursesPath = (pathname: string): boolean =>
  /^\/(__courses|assessment-skills|courses|deleted-courses|course-categories|category-rules|enrolments|progress)(\/|$)/.test(
    pathname,
  );

/** Answers one course, enrolment or progress request, or one of a test's control requests. */
export async function answerCourses(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  const isControl = url.pathname === CONTROL_PATH || url.pathname === LOG_PATH;
  const unreachable = tokenOf(req).startsWith(UNREACHABLE);
  const result = isControl ? await answerControl(req, url) : await answer(req, url);
  if (result === null || unreachable) {
    req.socket.destroy();
  } else {
    send(res, result);
  }
}
