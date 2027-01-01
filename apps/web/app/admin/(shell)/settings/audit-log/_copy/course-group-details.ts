import { counted } from './membership-details';

/** The lines about the groups inside one course, which are only kept by their name. */
export const COURSE_GROUP_DETAILS: Readonly<Record<string, (value: string[]) => string>> = {
  courseGroup: ([name]) => `Group in the course: ${name}`,
  previousCourseGroup: ([name]) => `Name before: ${name}`,
  groupSet: ([name]) => `Set of groups: ${name}`,
  previousGroupSet: ([name]) => `Name before: ${name}`,
  groups: ([count = '']) => `${counted(count, 'group', 'groups')} in it`,
  peopleAdded: ([count = '']) => `${counted(count, 'person', 'people')} added`,
  peopleRemoved: ([count = '']) => `${counted(count, 'person', 'people')} taken out`,
};
