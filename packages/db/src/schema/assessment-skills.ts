import { sql } from 'drizzle-orm';
import { check, foreignKey, index, pgTable, unique, uuid } from 'drizzle-orm/pg-core';
import { courseItems } from './course-modules.js';
import { libraryItems } from './library-items.js';
import { skills } from './skills.js';

/** A library assessment and each copy in a course have independent skill selections. */
export const assessmentSkills = pgTable(
  'assessment_skills',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id').notNull(),
    courseItemId: uuid('course_item_id'),
    libraryItemId: uuid('library_item_id'),
    skillId: uuid('skill_id').notNull(),
  },
  (t) => [
    check(
      'assessment_skills_one_item',
      sql`num_nonnulls(${t.courseItemId}, ${t.libraryItemId}) = 1`,
    ),
    unique('assessment_skills_course_skill').on(t.courseItemId, t.skillId),
    unique('assessment_skills_library_skill').on(t.libraryItemId, t.skillId),
    index('assessment_skills_skill').on(t.skillId),
    foreignKey({
      name: 'assessment_skills_course_organisation_fk',
      columns: [t.courseItemId, t.organisationId],
      foreignColumns: [courseItems.id, courseItems.organisationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'assessment_skills_library_organisation_fk',
      columns: [t.libraryItemId, t.organisationId],
      foreignColumns: [libraryItems.id, libraryItems.organisationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'assessment_skills_skill_organisation_fk',
      columns: [t.skillId, t.organisationId],
      foreignColumns: [skills.id, skills.organisationId],
    }).onDelete('cascade'),
  ],
);
