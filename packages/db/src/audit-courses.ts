import * as news from './audit-course-announcements.js';
import {
  COMPLETION_DETAILS,
  COMPLETION_TARGETS,
  type CompletionAudit,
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
import {
  type HandInReviewed,
  handInReviewed,
  type PeerReviewChanged,
  peerReviewChanged,
} from './audit-hand-ins.js';
import { type CategoryRenamed, categoryRenamed } from './audit-course-categories.js';
import * as groups from './audit-course-groups.js';
import { type SurveyChange, surveyChange } from './audit-course-survey.js';
import { type ItemRestored, itemRestored } from './audit-course-modules.js';
import { countsToRecord, type ModulesChanged, modulesChanged } from './audit-module-counts.js';
import { type Deleted, deleted } from './audit-names.js';
import {
  type Cmi5Package,
  cmi5Package,
  type ScormPackage,
  scormPackage,
} from './audit-packages.js';
import {
  type DueDatesChanged,
  dueDatesChanged,
  type EnrolmentEnd,
  enrolmentEnd,
  type EnrolmentGiven,
  enrolmentGiven,
  type RequestAnswered,
  requestAnswered,
  type SeveralGiven,
  severalGiven,
} from './audit-courses-given.js';
import { id, oneOf } from './audit-roles.js';
import { type RuleOnCourse, ruleOnCourse } from './audit-rules.js';
import { type RuleOnCategory, ruleOnCategory } from './audit-category.js';

export { countsToRecord, type ModulesChanged, modulesChanged };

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
const AUDITED_COURSE_FIELDS = [
  ...COURSE_FIELDS,
  'catalog',
  'joining',
  'joinCode',
  'certificates',
  'grades',
  'skills',
] as const;
type CourseChange = { changed: (typeof AUDITED_COURSE_FIELDS)[number][] };

/** The rules and paths it was taken out of, so an admin finds in the log what they were. */
export type CourseDeleted = Deleted & { ruleIds?: string[]; pathIds?: string[] };

const courseDeleted = ({ name, ruleIds, pathIds }: CourseDeleted): CourseDeleted => ({
  ...deleted({ name }),
  ...(ruleIds && { ruleIds: ruleIds.map(id) }),
  ...(pathIds && { pathIds: pathIds.map(id) }),
});

const KEEPERS = ['rule', 'path'] as const;
/** `keptBy` is there when a rule or a learning path still covers the person, who stays enrolled. */
export type EnrolmentTaken = { courseId: string; keptBy?: (typeof KEEPERS)[number] };

const enrolmentTaken = ({ courseId, keptBy }: EnrolmentTaken): EnrolmentTaken => ({
  courseId: id(courseId),
  ...(keptBy === undefined ? {} : { keptBy: oneOf(KEEPERS, keptBy, 'what keeps them') }),
});

const none = (): Record<string, never> => ({});
const courseChange = ({ changed }: CourseChange): CourseChange => ({
  changed: changed.map((field) => oneOf(AUDITED_COURSE_FIELDS, field, 'a changed field')),
});

export interface CourseAudit
  extends CompletionAudit, news.AnnouncementAudit, groups.CourseGroupsAudit {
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
  'course.due_dates_changed': DueDatesChanged;
  'enrolment.added': EnrolmentGiven;
  'enrolment.several_added': SeveralGiven;
  'enrolment.removed': EnrolmentTaken;
  'enrolment.due_changed': EnrolmentGiven;
  'enrolment.waitlisted': RequestAnswered;
  'enrolment.declined': RequestAnswered;
  'enrolment.hand_in_reviewed': HandInReviewed;
  'enrolment.peer_review_given': PeerReviewChanged;
  'enrolment.peer_review_removed': PeerReviewChanged;
  'enrolment.end_changed': EnrolmentEnd;
  'enrolment.exported': AllLearnersExported;
  'enrolment_rule.created': RuleOnCourse;
  'enrolment_rule.deleted': RuleOnCourse;
  'enrolment_rule.due_changed': RuleOnCourse;
  'enrolment_rule.category_added': RuleOnCategory;
  'enrolment_rule.category_removed': RuleOnCategory;
}

export const COURSE_DETAILS = {
  ...news.ANNOUNCEMENT_DETAILS,
  ...groups.COURSE_GROUP_DETAILS,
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
  'course.due_dates_changed': dueDatesChanged,
  'enrolment.added': enrolmentGiven,
  'enrolment.several_added': severalGiven,
  'enrolment.removed': enrolmentTaken,
  'enrolment.due_changed': enrolmentGiven,
  'enrolment.waitlisted': requestAnswered,
  'enrolment.declined': requestAnswered,
  ...COMPLETION_DETAILS,
  'enrolment.hand_in_reviewed': handInReviewed,
  'enrolment.peer_review_given': peerReviewChanged,
  'enrolment.peer_review_removed': peerReviewChanged,
  'enrolment.end_changed': enrolmentEnd,
  'enrolment.exported': allLearnersExported,
  'enrolment_rule.created': ruleOnCourse,
  'enrolment_rule.deleted': ruleOnCourse,
  'enrolment_rule.due_changed': ruleOnCourse,
  'enrolment_rule.category_added': ruleOnCategory,
  'enrolment_rule.category_removed': ruleOnCategory,
};

export const COURSE_TARGETS = {
  ...news.ANNOUNCEMENT_TARGETS,
  ...groups.COURSE_GROUP_TARGETS,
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
  'course.due_dates_changed': 'course',
  'enrolment.added': 'person',
  'enrolment.several_added': 'organisation',
  'enrolment.removed': 'person',
  'enrolment.due_changed': 'person',
  'enrolment.waitlisted': 'person',
  'enrolment.declined': 'person',
  ...COMPLETION_TARGETS,
  'enrolment.hand_in_reviewed': 'person',
  'enrolment.peer_review_given': 'person',
  'enrolment.peer_review_removed': 'person',
  'enrolment.end_changed': 'person',
  'enrolment.exported': 'organisation',
  'enrolment_rule.created': 'course',
  'enrolment_rule.deleted': 'course',
  'enrolment_rule.due_changed': 'course',
  'enrolment_rule.category_added': 'organisation',
  'enrolment_rule.category_removed': 'organisation',
} as const satisfies Record<keyof CourseAudit, string>;
