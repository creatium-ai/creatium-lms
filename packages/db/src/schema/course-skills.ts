import { foreignKey, index, pgTable, primaryKey, uuid } from 'drizzle-orm/pg-core';
import { courses } from './courses.js';
import { skills } from './skills.js';

/**
 * The skills a course supports, as its author chose them. Nothing reads these to set a level: they
 * only say which finished courses to show beside one.
 */
export const courseSkills = pgTable(
  'course_skills',
  {
    courseId: uuid('course_id').notNull(),
    skillId: uuid('skill_id').notNull(),
    organisationId: uuid('organisation_id').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.courseId, t.skillId] }),
    index('course_skills_skill').on(t.skillId),
    foreignKey({
      name: 'course_skills_course',
      columns: [t.courseId, t.organisationId],
      foreignColumns: [courses.id, courses.organisationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'course_skills_skill_company',
      columns: [t.skillId, t.organisationId],
      foreignColumns: [skills.id, skills.organisationId],
    }).onDelete('cascade'),
  ],
);
