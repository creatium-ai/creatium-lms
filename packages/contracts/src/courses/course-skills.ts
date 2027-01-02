import { z } from 'zod';
import { Skill } from '../learner/skills.js';
import { chosenSkillIds } from './assessment.js';

/** The skills a course supports. Finishing it is shown beside a level and never changes one. */
export const CourseSkills = z.strictObject({ skillIds: chosenSkillIds });
export type CourseSkills = z.infer<typeof CourseSkills>;

/** An edit must name the skills its author saw. */
export const CourseSkillsEdit = CourseSkills.extend({ was: chosenSkillIds });
export type CourseSkillsEdit = z.infer<typeof CourseSkillsEdit>;

export const MySkillParams = z.strictObject({ skillId: z.guid().toLowerCase() });

const shown = { id: z.guid(), title: z.string() };

/** How many courses one answer holds at most. */
export const SKILL_COURSES_MAX = 100;

/** The learner's own courses for one skill, the finished ones first. */
export const MySkillCourses = z.strictObject({
  courses: z.array(
    z.strictObject({
      ...shown,
      state: z.enum(['not_started', 'in_progress', 'completed']),
      completedOn: z.iso.date().nullable(),
    }),
  ),
});
export type MySkillCourses = z.infer<typeof MySkillCourses>;

/** What one person finished for the skills of the company, newest first. */
export const PersonSkillEvidence = z.strictObject({
  courses: z.array(
    z.strictObject({
      ...shown,
      completedOn: z.iso.date(),
      skills: z.array(Skill.pick({ id: true, name: true })),
    }),
  ),
  /** They finished older ones too, which are not here. */
  more: z.boolean(),
});
export type PersonSkillEvidence = z.infer<typeof PersonSkillEvidence>;
