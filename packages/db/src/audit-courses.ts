import { type Deleted, deleted } from './audit-names.js';
import { count as countOf } from './audit-people.js';
import { id, oneOf } from './audit-roles.js';
import { type Among } from './courses/course-scope.js';
import { LEARNER_STATUSES, type LearnerStatus } from './courses/learner-status.js';
import { type ModuleCounts } from './courses/modules/plan.js';
import { SCORM_VERSIONS } from './schema.js';
import { ENROLMENT_RULE_KINDS } from './schema/enrolment-rules.js';

/** `itemId` is there when the package went to an item of a course made of modules. */
export type Cmi5Package = { version: string; itemId?: string };
export type ScormPackage = Cmi5Package & { scormVersion: string };
const DUE_KINDS = ['none', 'fixed', 'relative'] as const;
type DueKind = (typeof DUE_KINDS)[number];
/** `due` is there when the rule came with a due date, or got another one. */
export type RuleOnCourse = {
  ruleId: string;
  kind: (typeof ENROLMENT_RULE_KINDS)[number];
  due?: DueKind;
};

const dueKind = (due: DueKind | undefined): { due?: DueKind } =>
  due === undefined ? {} : { due: oneOf(DUE_KINDS, due, 'a due date kind') };

function versionNumber(value: unknown): string {
  if (typeof value !== 'string' || !/^[1-9]\d{0,8}$/.test(value)) {
    throw new Error('audit: a version is recorded by its number only');
  }
  return value;
}

export const cmi5Package = (given: Cmi5Package): Cmi5Package => ({
  version: versionNumber(given.version),
  ...(given.itemId === undefined ? {} : { itemId: id(given.itemId) }),
});

export const scormPackage = (given: ScormPackage): ScormPackage => ({
  ...cmi5Package(given),
  scormVersion: oneOf(SCORM_VERSIONS, given.scormVersion, 'a SCORM version'),
});

export const ruleOnCourse = (given: RuleOnCourse): RuleOnCourse => ({
  ruleId: id(given.ruleId),
  kind: oneOf(ENROLMENT_RULE_KINDS, given.kind, 'a rule kind'),
  ...dueKind(given.due),
});

const MODULE_COUNTS = [
  'modulesAdded',
  'modulesChanged',
  'modulesRemoved',
  'itemsAdded',
  'itemsChanged',
  'itemsRemoved',
] as const satisfies (keyof ModuleCounts)[];

export type ModulesChanged = Record<(typeof MODULE_COUNTS)[number], string>;

function count(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{1,4}$/.test(value)) {
    throw new Error('audit: a change of modules is recorded by its counts only');
  }
  return value;
}

export const modulesChanged = (given: ModulesChanged): ModulesChanged =>
  Object.fromEntries(MODULE_COUNTS.map((name) => [name, count(given[name])])) as ModulesChanged;

export const countsToRecord = (counts: ModuleCounts): ModulesChanged =>
  Object.fromEntries(MODULE_COUNTS.map((name) => [name, String(counts[name])])) as ModulesChanged;

/** `content` is all that a course without modules plays: its kind, address and completion rule. */
export const COURSE_FIELDS = [
  'title',
  'description',
  'objectives',
  'category',
  'thumbnailUrl',
  'content',
  'inOrder',
] as const;
export type CourseField = (typeof COURSE_FIELDS)[number];
type CourseChange = { changed: CourseField[] };
/** What the file of a course held, on its way out or in. */
export type FileCounts = { modules: string; lessons: string };
/** With what says how it was made: as a copy of another course, or from the file of one. */
type CourseCreated = { copiedFrom?: string } | FileCounts;

/** The rules and paths it was taken out of, so an admin finds in the log what they were. */
export type CourseDeleted = Deleted & { ruleIds?: string[]; pathIds?: string[] };

const courseDeleted = ({ name, ruleIds, pathIds }: CourseDeleted): CourseDeleted => ({
  ...deleted({ name }),
  ...(ruleIds && { ruleIds: ruleIds.map(id) }),
  ...(pathIds && { pathIds: pathIds.map(id) }),
});

/** A category has no id and no row of its own: its names are all there is to record. */
export type CategoryRenamed = { category: string; previousCategory: string; courses: string };
const MAX_CATEGORY = 60;

function categoryName(value: unknown): string {
  if (typeof value !== 'string' || value === '' || [...value].length > MAX_CATEGORY) {
    throw new Error('audit: a category is recorded by its name');
  }
  return value;
}

const categoryRenamed = (given: CategoryRenamed): CategoryRenamed => ({
  category: categoryName(given.category),
  previousCategory: categoryName(given.previousCategory),
  courses: countOf(given.courses),
});

const KEEPERS = ['rule', 'path'] as const;
export type EnrolmentGiven = { courseId: string; due?: DueKind };
/** UTC days, or `none`. */
export type EnrolmentEnd = { courseId: string; from: string; to: string };
/** `keptBy` is there when a rule or a learning path still covers the person, who stays enrolled. */
export type EnrolmentTaken = { courseId: string; keptBy?: (typeof KEEPERS)[number] };

const enrolmentGiven = ({ courseId, due }: EnrolmentGiven): EnrolmentGiven => ({
  courseId: id(courseId),
  ...dueKind(due),
});

function day(value: unknown): string {
  if (typeof value !== 'string' || !/^(none|\d{4}-\d{2}-\d{2})$/.test(value)) {
    throw new Error('audit: an end of access is recorded by its days only');
  }
  return value;
}

const enrolmentEnd = ({ courseId, from, to }: EnrolmentEnd): EnrolmentEnd => ({
  courseId: id(courseId),
  from: day(from),
  to: day(to),
});

const enrolmentTaken = ({ courseId, keptBy }: EnrolmentTaken): EnrolmentTaken => ({
  courseId: id(courseId),
  ...(keptBy === undefined ? {} : { keptBy: oneOf(KEEPERS, keptBy, 'what keeps them') }),
});

/** Which people of the course a file was asked for, and how many it held. Never who. */
export type LearnersExported = { filter: LearnerStatus; rows: string } & Among;

const among = ({ unitId, groupId }: Among): Among => ({
  ...(unitId === undefined ? {} : { unitId: id(unitId) }),
  ...(groupId === undefined ? {} : { groupId: id(groupId) }),
});

const learnersExported = ({ filter, rows, ...of }: LearnersExported): LearnersExported => ({
  filter: oneOf(LEARNER_STATUSES, filter, 'a filter of learners'),
  rows: countOf(rows),
  ...among(of),
});

/**
 * The same for a file with every course, where a person has a line for each. `unitId` is there
 * when it was only for the people of one unit.
 */
export type AllLearnersExported = { filter: LearnerStatus; lines: string; unitId?: string };

const allLearnersExported = (given: AllLearnersExported): AllLearnersExported => ({
  filter: oneOf(LEARNER_STATUSES, given.filter, 'a filter of learners'),
  lines: countOf(given.lines),
  ...(given.unitId === undefined ? {} : { unitId: id(given.unitId) }),
});

const fileCounts = ({ modules, lessons }: FileCounts): FileCounts => ({
  modules: countOf(modules),
  lessons: countOf(lessons),
});

const courseCreated = (given: CourseCreated): CourseCreated => {
  if ('lessons' in given) {
    return fileCounts(given);
  }
  return given.copiedFrom === undefined ? {} : { copiedFrom: id(given.copiedFrom) };
};

const none = (): Record<string, never> => ({});
const courseChange = ({ changed }: CourseChange): CourseChange => ({
  changed: changed.map((field) => oneOf(COURSE_FIELDS, field, 'a changed field')),
});

export interface CourseAudit {
  'course.created': CourseCreated;
  'course.updated': CourseChange;
  'course.published': Record<string, never>;
  'course.unpublished': Record<string, never>;
  'course.deleted': CourseDeleted;
  'course.restored': Record<string, never>;
  'course.deleted_for_good': Deleted;
  'course.scorm_package_added': ScormPackage;
  'course.cmi5_package_added': Cmi5Package;
  'course.modules_changed': ModulesChanged;
  'course.exported': FileCounts;
  'course.learners_exported': LearnersExported;
  'course.category_renamed': CategoryRenamed;
  'enrolment.added': EnrolmentGiven;
  'enrolment.removed': EnrolmentTaken;
  'enrolment.due_changed': EnrolmentGiven;
  'enrolment.end_changed': EnrolmentEnd;
  'enrolment.exported': AllLearnersExported;
  'enrolment_rule.created': RuleOnCourse;
  'enrolment_rule.deleted': RuleOnCourse;
  'enrolment_rule.due_changed': RuleOnCourse;
}

export const COURSE_DETAILS = {
  'course.created': courseCreated,
  'course.updated': courseChange,
  'course.published': none,
  'course.unpublished': none,
  'course.deleted': courseDeleted,
  'course.restored': none,
  'course.deleted_for_good': deleted,
  'course.scorm_package_added': scormPackage,
  'course.cmi5_package_added': cmi5Package,
  'course.modules_changed': modulesChanged,
  'course.exported': fileCounts,
  'course.learners_exported': learnersExported,
  'course.category_renamed': categoryRenamed,
  'enrolment.added': enrolmentGiven,
  'enrolment.removed': enrolmentTaken,
  'enrolment.due_changed': enrolmentGiven,
  'enrolment.end_changed': enrolmentEnd,
  'enrolment.exported': allLearnersExported,
  'enrolment_rule.created': ruleOnCourse,
  'enrolment_rule.deleted': ruleOnCourse,
  'enrolment_rule.due_changed': ruleOnCourse,
};

export const COURSE_TARGETS = {
  'course.created': 'course',
  'course.updated': 'course',
  'course.published': 'course',
  'course.unpublished': 'course',
  'course.deleted': 'course',
  'course.restored': 'course',
  'course.deleted_for_good': 'course',
  'course.scorm_package_added': 'course',
  'course.cmi5_package_added': 'course',
  'course.modules_changed': 'course',
  'course.exported': 'course',
  'course.learners_exported': 'course',
  'course.category_renamed': 'organisation',
  'enrolment.added': 'person',
  'enrolment.removed': 'person',
  'enrolment.due_changed': 'person',
  'enrolment.end_changed': 'person',
  'enrolment.exported': 'organisation',
  'enrolment_rule.created': 'course',
  'enrolment_rule.deleted': 'course',
  'enrolment_rule.due_changed': 'course',
} as const satisfies Record<keyof CourseAudit, string>;
