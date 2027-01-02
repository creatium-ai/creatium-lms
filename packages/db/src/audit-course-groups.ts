import { count } from './audit-people.js';

// A group of a course has no page and no record of its own, so the course's record has its name.
const MAX_NAME = 200;

const nameOf =
  (what: string) =>
  (value: unknown): string => {
    if (typeof value !== 'string' || value === '' || [...value].length > MAX_NAME) {
      throw new Error(`audit: ${what} is recorded by its name`);
    }
    return value;
  };

export const courseGroupName = nameOf('a group of a course');
export const groupSetName = nameOf('a set of groups');

/** How many people are in it. Never who. */
type CourseGroup = { courseGroup: string; people: string };
type CourseGroupChanged = {
  courseGroup: string;
  previousCourseGroup?: string;
  peopleAdded: string;
  peopleRemoved: string;
};
/** How many groups are in the set. */
type GroupSet = { groupSet: string; groups: string };
type GroupSetChanged = GroupSet & { previousGroupSet?: string };

export interface CourseGroupsAudit {
  'course.group_added': CourseGroup;
  'course.group_changed': CourseGroupChanged;
  'course.group_deleted': CourseGroup;
  'course.group_set_added': GroupSet;
  'course.group_set_changed': GroupSetChanged;
  'course.group_set_deleted': GroupSet;
}

const courseGroup = (given: CourseGroup): CourseGroup => ({
  courseGroup: courseGroupName(given.courseGroup),
  people: count(given.people),
});

const courseGroupChanged = (given: CourseGroupChanged): CourseGroupChanged => ({
  courseGroup: courseGroupName(given.courseGroup),
  ...(given.previousCourseGroup === undefined
    ? {}
    : { previousCourseGroup: courseGroupName(given.previousCourseGroup) }),
  peopleAdded: count(given.peopleAdded),
  peopleRemoved: count(given.peopleRemoved),
});

const groupSet = (given: GroupSet): GroupSet => ({
  groupSet: groupSetName(given.groupSet),
  groups: count(given.groups),
});

const groupSetChanged = (given: GroupSetChanged): GroupSetChanged => ({
  ...groupSet(given),
  ...(given.previousGroupSet === undefined
    ? {}
    : { previousGroupSet: groupSetName(given.previousGroupSet) }),
});

export const COURSE_GROUP_DETAILS = {
  'course.group_added': courseGroup,
  'course.group_changed': courseGroupChanged,
  'course.group_deleted': courseGroup,
  'course.group_set_added': groupSet,
  'course.group_set_changed': groupSetChanged,
  'course.group_set_deleted': groupSet,
};

export const COURSE_GROUP_TARGETS = {
  'course.group_added': 'course',
  'course.group_changed': 'course',
  'course.group_deleted': 'course',
  'course.group_set_added': 'course',
  'course.group_set_changed': 'course',
  'course.group_set_deleted': 'course',
} as const satisfies Record<keyof CourseGroupsAudit, string>;
