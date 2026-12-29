import { z } from 'zod';
import { hasVisibleName, VISIBLE_NAME_REQUIRED } from '../visible-name.js';

/** One 1–5 scale for both learner levels and role targets, so gaps compare like with like. */
export const SkillLevel = z.number().int().min(1).max(5);
export type SkillLevel = z.infer<typeof SkillLevel>;

export const SKILL_NAME_MAX = 120;
export const Skill = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1).max(SKILL_NAME_MAX),
  description: z.string().max(1000).optional(),
});
export type Skill = z.infer<typeof Skill>;

export const SkillNameBody = z.strictObject({
  name: Skill.shape.name
    .refine((name) => !/[\p{Cc}\u2028\u2029]/u.test(name))
    .refine(hasVisibleName, VISIBLE_NAME_REQUIRED),
});
export const AssessmentSkillList = z.object({
  items: z.array(Skill.pick({ id: true, name: true })),
  nextCursor: z.string().nullable(),
});
export type AssessmentSkillList = z.infer<typeof AssessmentSkillList>;

export const SkillList = z.object({
  items: z.array(
    Skill.extend({
      titleCount: z.number().int().nonnegative(),
      assessmentCount: z.number().int().nonnegative(),
    }),
  ),
  nextCursor: z.string().nullable(),
});
export type SkillList = z.infer<typeof SkillList>;

/** Gaps are measured against the role's target, not set per learner. */
export const RoleSkillTarget = z.object({
  jobRoleId: z.uuid(),
  skillId: z.uuid(),
  targetLevel: SkillLevel,
});
export type RoleSkillTarget = z.infer<typeof RoleSkillTarget>;
