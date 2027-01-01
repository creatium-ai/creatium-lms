import { z } from 'zod';
import { GROUP_LIMITS, GroupName } from '../groups.js';
import { searchText } from '../search-text.js';
import { CourseParams } from './course.js';

/** Groups inside one course, such as a morning and an evening class. Not those of the company. */
export const COURSE_GROUP_LIMITS = {
  name: GROUP_LIMITS.name,
  /** Groups of one course, and sets of them. */
  groups: 100,
  /** People put in or taken out at once. */
  people: 500,
  pageSize: 100,
  defaultPageSize: 50,
} as const;

const Id = z.guid().toLowerCase();
const once = (ids: string[]): string[] => [...new Set(ids)];
const People = z.array(Id).max(COURSE_GROUP_LIMITS.people).transform(once);

export const CourseGroupParams = CourseParams.extend({ groupId: Id });
export type CourseGroupParams = z.infer<typeof CourseGroupParams>;
export const CourseGroupSetParams = CourseParams.extend({ setId: Id });
export type CourseGroupSetParams = z.infer<typeof CourseGroupSetParams>;

export const CourseGroup = z.object({
  id: z.guid(),
  name: z.string(),
  /** Those of its people the reader may see. */
  people: z.int().nonnegative(),
});
export type CourseGroup = z.infer<typeof CourseGroup>;

/** Several groups under one name. `people` has whoever is in more than one of them once. */
export const CourseGroupSet = CourseGroup.extend({ groupIds: z.array(z.guid()) });
export type CourseGroupSet = z.infer<typeof CourseGroupSet>;

export const CourseGroups = z.object({
  groups: z.array(CourseGroup),
  sets: z.array(CourseGroupSet),
});
export type CourseGroups = z.infer<typeof CourseGroups>;

/** The id of what was made. */
export const CourseGroupMade = z.object({ id: z.guid() });
export type CourseGroupMade = z.infer<typeof CourseGroupMade>;

export const NewCourseGroupBody = z.strictObject({
  name: GroupName,
  /** People of the course to start with. */
  personIds: People.default([]),
});
export type NewCourseGroupBody = z.infer<typeof NewCourseGroupBody>;

interface PeopleMoves {
  add?: string[];
  remove?: string[];
}
const fewEnough = ({ add = [], remove = [] }: PeopleMoves): boolean =>
  add.length + remove.length <= COURSE_GROUP_LIMITS.people;
const eachOneWay = ({ add = [], remove = [] }: PeopleMoves): boolean =>
  !add.some((id) => remove.includes(id));

/** All of it is saved, or nothing. */
export const ChangeCourseGroupBody = z
  .strictObject({
    name: GroupName.optional(),
    /** The name the sender saw. A new name is refused (409) when someone else changed it. */
    was: z.string().optional(),
    add: People.optional(),
    remove: People.optional(),
  })
  .refine(({ name, add, remove }) => [name, add, remove].some((given) => given?.length), {
    message: 'Give a name or people to change',
  })
  .refine(fewEnough, {
    path: ['add'],
    message: `Change up to ${COURSE_GROUP_LIMITS.people} people at once`,
  })
  .refine(eachOneWay, { path: ['add'], message: 'Nobody can be both added and removed' });
export type ChangeCourseGroupBody = z.infer<typeof ChangeCourseGroupBody>;

/** How many people the sender saw in it. A deletion is refused when there are others by now. */
export const DeleteCourseGroupQuery = z.strictObject({
  people: z.coerce.number().int().nonnegative().optional(),
});
export type DeleteCourseGroupQuery = z.infer<typeof DeleteCourseGroupQuery>;

/** `q` finds a few letters of a name or an email. `groupId`: says who is in that group. */
export const CoursePeopleQuery = z.object({
  q: searchText(GROUP_LIMITS.search).optional(),
  groupId: Id.optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(COURSE_GROUP_LIMITS.pageSize)
    .default(COURSE_GROUP_LIMITS.defaultPageSize),
  cursor: z.string().min(1).max(GROUP_LIMITS.cursor).optional(),
});
export type CoursePeopleQuery = z.infer<typeof CoursePeopleQuery>;

const CoursePersonName = z.object({
  id: z.guid(),
  displayName: z.string().nullable(),
  email: z.string(),
});
export const CoursePerson = CoursePersonName.extend({ inGroup: z.boolean() });
export type CoursePerson = z.infer<typeof CoursePerson>;

export const CoursePeople = z.object({
  items: z.array(CoursePerson),
  nextCursor: z.string().nullable(),
});
export type CoursePeople = z.infer<typeof CoursePeople>;

const FEWEST = 2;

export const SplitCourseQuery = z.object({
  into: z.coerce.number().int().min(FEWEST).max(COURSE_GROUP_LIMITS.groups),
});
export type SplitCourseQuery = z.infer<typeof SplitCourseQuery>;

/** How everyone would be split. Nothing is saved yet. */
export const SplitPreview = z.object({
  groups: z.array(z.object({ name: z.string(), people: z.array(CoursePersonName) })),
});
export type SplitPreview = z.infer<typeof SplitPreview>;

/** The preview as it was shown. All of these groups are made, or none. */
export const SplitCourseBody = z
  .strictObject({
    groups: z
      .array(z.strictObject({ name: GroupName, personIds: People }))
      .min(FEWEST)
      .max(COURSE_GROUP_LIMITS.groups),
  })
  .refine(
    ({ groups }) =>
      groups.flatMap(({ personIds }) => personIds).length <= COURSE_GROUP_LIMITS.people,
    { path: ['groups'], message: `Split up to ${COURSE_GROUP_LIMITS.people} people at once` },
  );
export type SplitCourseBody = z.infer<typeof SplitCourseBody>;

const GroupsOfSet = z
  .array(Id)
  .max(COURSE_GROUP_LIMITS.groups)
  .transform(once)
  .refine((ids) => ids.length >= FEWEST, 'Choose at least two groups');

export const NewCourseGroupSetBody = z.strictObject({ name: GroupName, groupIds: GroupsOfSet });
export type NewCourseGroupSetBody = z.infer<typeof NewCourseGroupSetBody>;

export const ChangeCourseGroupSetBody = z
  .strictObject({
    name: GroupName.optional(),
    groupIds: GroupsOfSet.optional(),
    /** What the sender saw. A field sent with it is refused (409) when someone else changed it. */
    was: z
      .strictObject({ name: z.string(), groupIds: z.array(Id) })
      .partial()
      .optional(),
  })
  .refine(({ name, groupIds }) => name !== undefined || groupIds !== undefined, {
    message: 'Give a name or groups to change',
  });
export type ChangeCourseGroupSetBody = z.infer<typeof ChangeCourseGroupSetBody>;
