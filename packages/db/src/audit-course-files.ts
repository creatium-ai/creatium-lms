import { type Deleted, deleted } from './audit-names.js';
import { count as countOf } from './audit-people.js';
import { courseGroupName, groupSetName } from './audit-course-groups.js';
import { id, oneOf } from './audit-roles.js';
import { LEARNER_STATUSES, type LearnerStatus } from './courses/learner-status.js';

/** What the file of a course held, on its way out or in. */
export type FileCounts = { modules: string; lessons: string };
/** With what says how it was made: as a copy of another course, or from the file of one. */
export type CourseCreated = { copiedFrom?: string } | FileCounts;

export const fileCounts = ({ modules, lessons }: FileCounts): FileCounts => ({
  modules: countOf(modules),
  lessons: countOf(lessons),
});

export const courseCreated = (given: CourseCreated): CourseCreated => {
  if ('lessons' in given) {
    return fileCounts(given);
  }
  return given.copiedFrom === undefined ? {} : { copiedFrom: id(given.copiedFrom) };
};

/** Which people of the course a file was asked for, and how many it held. Never who. */
export type LearnersExported = { filter: LearnerStatus; rows: string } & Among;

/** A group or a set of the course itself is kept by its name, as it has no page of its own. */
interface Among {
  unitId?: string;
  groupId?: string;
  courseGroup?: string;
  groupSet?: string;
}

const among = ({ unitId, groupId, courseGroup, groupSet }: Among): Among => ({
  ...(unitId === undefined ? {} : { unitId: id(unitId) }),
  ...(groupId === undefined ? {} : { groupId: id(groupId) }),
  ...(courseGroup === undefined ? {} : { courseGroup: courseGroupName(courseGroup) }),
  ...(groupSet === undefined ? {} : { groupSet: groupSetName(groupSet) }),
});

export const learnersExported = ({ filter, rows, ...of }: LearnersExported): LearnersExported => ({
  filter: oneOf(LEARNER_STATUSES, filter, 'a filter of learners'),
  rows: countOf(rows),
  ...among(of),
});

/**
 * The same for a file with every course, where a person has a line for each. `unitId` is there
 * when it was only for the people of one unit.
 */
export type AllLearnersExported = { filter: LearnerStatus; lines: string; unitId?: string };

export const allLearnersExported = (given: AllLearnersExported): AllLearnersExported => ({
  filter: oneOf(LEARNER_STATUSES, given.filter, 'a filter of learners'),
  lines: countOf(given.lines),
  ...(given.unitId === undefined ? {} : { unitId: id(given.unitId) }),
});

const ORDERED_BY = ['button', 'new_course'] as const;
/** What asked for a made picture: a person's press, or the company's switch for new courses. */
export type PictureOrdered = { asked: (typeof ORDERED_BY)[number] };
export const pictureOrdered = ({ asked }: PictureOrdered): PictureOrdered => ({
  asked: oneOf(ORDERED_BY, asked, 'what asked for a picture'),
});

/** The rules and paths it was taken out of, so an admin finds in the log what they were. */
export type CourseDeleted = Deleted & { ruleIds?: string[]; pathIds?: string[] };

export const courseDeleted = ({ name, ruleIds, pathIds }: CourseDeleted): CourseDeleted => ({
  ...deleted({ name }),
  ...(ruleIds && { ruleIds: ruleIds.map(id) }),
  ...(pathIds && { pathIds: pathIds.map(id) }),
});
