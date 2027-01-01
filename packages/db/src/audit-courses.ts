import {
  type MarkedComplete,
  markedComplete,
  type MarkRemoved,
  markRemoved,
} from './audit-completion-marks.js';
import {
  type AllLearnersExported,
  allLearnersExported,
  type CourseCreated,
  courseCreated,
  type FileCounts,
  fileCounts,
  type LearnersExported,
  learnersExported,
  type PictureOrdered,
  pictureOrdered,
} from './audit-course-files.js';
import { type ItemRestored, itemRestored } from './audit-course-modules.js';
import { countsToRecord, type ModulesChanged, modulesChanged } from './audit-module-counts.js';
import { type Deleted, deleted } from './audit-names.js';
import { count as countOf } from './audit-people.js';
import { id, oneOf } from './audit-roles.js';
import { type DueKind, dueKind, type RuleOnCourse, ruleOnCourse } from './audit-rules.js';
import { SCORM_VERSIONS } from './schema.js';

export { countsToRecord, type ModulesChanged, modulesChanged };

/** `itemId` is there when the package went to an item of a course made of modules. */
export type Cmi5Package = { version: string; itemId?: string };
export type ScormPackage = Cmi5Package & { scormVersion: string; prerequisite?: string };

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
  ...(given.prerequisite === undefined
    ? {}
    : {
        prerequisite: oneOf(
          ['followed', 'unsupported'] as const,
          given.prerequisite,
          'a prerequisite decision',
        ),
      }),
  scormVersion: oneOf(SCORM_VERSIONS, given.scormVersion, 'a SCORM version'),
});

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
// A certificate policy is on its own row, outside the editable course columns.
const AUDITED_COURSE_FIELDS = [...COURSE_FIELDS, 'catalog', 'joining', 'certificates'] as const;
type CourseChange = { changed: (typeof AUDITED_COURSE_FIELDS)[number][] };
export const SURVEY_FIELDS = ['enabled', 'withNames', 'questions'] as const;
export type SurveyField = (typeof SURVEY_FIELDS)[number];
type SurveyChange = { changed: SurveyField[] };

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

/** A request for a course. The reason is for the person, and is in their notification only. */
type RequestAnswered = { courseId: string };
const requestAnswered = ({ courseId }: RequestAnswered): RequestAnswered => ({
  courseId: id(courseId),
});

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

const none = (): Record<string, never> => ({});
const courseChange = ({ changed }: CourseChange): CourseChange => ({
  changed: changed.map((field) => oneOf(AUDITED_COURSE_FIELDS, field, 'a changed field')),
});

const surveyChange = ({ changed }: SurveyChange): SurveyChange => ({
  changed: changed.map((field) => oneOf(SURVEY_FIELDS, field, 'a changed field')),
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
  'course.item_restored': ItemRestored;
  'course.exported': FileCounts;
  'course.learners_exported': LearnersExported;
  'course.category_renamed': CategoryRenamed;
  'course.survey_changed': SurveyChange;
  'course.picture_ordered': PictureOrdered;
  'enrolment.added': EnrolmentGiven;
  'enrolment.removed': EnrolmentTaken;
  'enrolment.due_changed': EnrolmentGiven;
  'enrolment.waitlisted': RequestAnswered;
  'enrolment.declined': RequestAnswered;
  'enrolment.marked_complete': MarkedComplete;
  'enrolment.mark_removed': MarkRemoved;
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
  'course.item_restored': itemRestored,
  'course.exported': fileCounts,
  'course.learners_exported': learnersExported,
  'course.category_renamed': categoryRenamed,
  'course.survey_changed': surveyChange,
  'course.picture_ordered': pictureOrdered,
  'enrolment.added': enrolmentGiven,
  'enrolment.removed': enrolmentTaken,
  'enrolment.due_changed': enrolmentGiven,
  'enrolment.waitlisted': requestAnswered,
  'enrolment.declined': requestAnswered,
  'enrolment.marked_complete': markedComplete,
  'enrolment.mark_removed': markRemoved,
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
  'course.item_restored': 'course',
  'course.exported': 'course',
  'course.learners_exported': 'course',
  'course.category_renamed': 'organisation',
  'course.survey_changed': 'course',
  'course.picture_ordered': 'course',
  'enrolment.added': 'person',
  'enrolment.removed': 'person',
  'enrolment.due_changed': 'person',
  'enrolment.waitlisted': 'person',
  'enrolment.declined': 'person',
  'enrolment.marked_complete': 'person',
  'enrolment.mark_removed': 'person',
  'enrolment.end_changed': 'person',
  'enrolment.exported': 'organisation',
  'enrolment_rule.created': 'course',
  'enrolment_rule.deleted': 'course',
  'enrolment_rule.due_changed': 'course',
} as const satisfies Record<keyof CourseAudit, string>;
