import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { courses, enrolments } from './courses.js';

/**
 * Parts of the people who have one course, such as a morning and an evening class. Not the groups
 * of the company, which are in `groups`. A person can be in several of one course.
 */
export const courseGroups = pgTable(
  'course_groups',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id').notNull(),
    courseId: uuid('course_id').notNull(),
    name: text('name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // The target of the keys that keep a member, and a set, inside one course of one company.
    unique('course_groups_place').on(t.id, t.courseId, t.organisationId),
    uniqueIndex('course_groups_name').on(t.courseId, sql`lower(${t.name})`),
    foreignKey({
      name: 'course_groups_course',
      columns: [t.courseId, t.organisationId],
      foreignColumns: [courses.id, courses.organisationId],
    }).onDelete('cascade'),
    check('course_groups_name_length', sql`char_length(${t.name}) between 1 and 200`),
  ],
);

/** Who is in a group. A trigger takes people out when their enrollment is removed. */
export const courseGroupMembers = pgTable(
  'course_group_members',
  {
    groupId: uuid('group_id').notNull(),
    courseId: uuid('course_id').notNull(),
    userId: uuid('user_id').notNull(),
    organisationId: uuid('organisation_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: 'course_group_members_pk', columns: [t.groupId, t.userId] }),
    index('course_group_members_person').on(t.userId, t.courseId),
    foreignKey({
      name: 'course_group_members_group',
      columns: [t.groupId, t.courseId, t.organisationId],
      foreignColumns: [courseGroups.id, courseGroups.courseId, courseGroups.organisationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'course_group_members_enrolment',
      columns: [t.userId, t.courseId],
      foreignColumns: [enrolments.userId, enrolments.courseId],
    }).onDelete('cascade'),
  ],
);

/** Several groups of one course under one name. Whoever is in more than one of them counts once. */
export const courseGroupSets = pgTable(
  'course_group_sets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id').notNull(),
    courseId: uuid('course_id').notNull(),
    name: text('name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('course_group_sets_place').on(t.id, t.courseId, t.organisationId),
    uniqueIndex('course_group_sets_name').on(t.courseId, sql`lower(${t.name})`),
    foreignKey({
      name: 'course_group_sets_course',
      columns: [t.courseId, t.organisationId],
      foreignColumns: [courses.id, courses.organisationId],
    }).onDelete('cascade'),
    check('course_group_sets_name_length', sql`char_length(${t.name}) between 1 and 200`),
  ],
);

export const courseGroupSetGroups = pgTable(
  'course_group_set_groups',
  {
    setId: uuid('set_id').notNull(),
    groupId: uuid('group_id').notNull(),
    courseId: uuid('course_id').notNull(),
    organisationId: uuid('organisation_id').notNull(),
  },
  (t) => [
    primaryKey({ name: 'course_group_set_groups_pk', columns: [t.setId, t.groupId] }),
    index('course_group_set_groups_group').on(t.groupId),
    foreignKey({
      name: 'course_group_set_groups_set',
      columns: [t.setId, t.courseId, t.organisationId],
      foreignColumns: [
        courseGroupSets.id,
        courseGroupSets.courseId,
        courseGroupSets.organisationId,
      ],
    }).onDelete('cascade'),
    foreignKey({
      name: 'course_group_set_groups_group_fk',
      columns: [t.groupId, t.courseId, t.organisationId],
      foreignColumns: [courseGroups.id, courseGroups.courseId, courseGroups.organisationId],
    }).onDelete('cascade'),
  ],
);
