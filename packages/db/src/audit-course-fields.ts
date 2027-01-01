import { oneOf } from './audit-roles.js';

/** `content` is all that a course without modules plays: its kind, address and completion rule. */
export const COURSE_FIELDS = [
  'title',
  'description',
  'objectives',
  'category',
  'thumbnailUrl',
  'content',
  'inOrder',
  'outlineLayout',
] as const;
export type CourseField = (typeof COURSE_FIELDS)[number];
// These are on rows of their own, outside the editable course columns.
const ON_OWN_ROWS = [
  'catalog',
  'joining',
  'joinCode',
  'certificates',
  'glossary',
  'grades',
  'skills',
] as const;
const AUDITED_COURSE_FIELDS = [...COURSE_FIELDS, ...ON_OWN_ROWS] as const;
export type CourseChange = { changed: (typeof AUDITED_COURSE_FIELDS)[number][] };

export const courseChange = ({ changed }: CourseChange): CourseChange => ({
  changed: changed.map((field) => oneOf(AUDITED_COURSE_FIELDS, field, 'a changed field')),
});
