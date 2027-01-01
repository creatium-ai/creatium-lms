/**
 * Why a change to the groups of a course was not made. All of it is undone: `people_gone` is for
 * one or more who are not in the course any more, `people_moved` for a group that has other people
 * by now than the caller saw. `set_used`: a lesson of the course is for this set of groups.
 */
export type WhyGroupsRefused =
  | 'no_course'
  | 'no_group'
  | 'no_set'
  | 'name_taken'
  | 'too_many'
  | 'people_gone'
  | 'people_moved'
  | 'name_changed'
  | 'groups_changed'
  | 'set_used'
  | 'too_many_people'
  | 'too_few_people';

export class CourseGroupsRefused extends Error {
  constructor(readonly why: WhyGroupsRefused) {
    super(why);
  }
}
