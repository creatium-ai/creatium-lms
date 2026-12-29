import { z } from 'zod';
import { SkillLevel } from './learner/skills.js';
import { JobRole, ListJobRolesQuery } from './org-units.js';

const Id = z.guid().toLowerCase();
export const JOB_TARGET_LIMIT = 100;
const Target = z.strictObject({ skillId: Id, targetLevel: SkillLevel });
const targets = z
  .array(Target)
  .max(JOB_TARGET_LIMIT)
  .refine(
    (rows) => new Set(rows.map((row) => row.skillId)).size === rows.length,
    'Choose each skill once',
  );
export const SaveJobTargets = z.strictObject({ expected: targets, targets });
export type SaveJobTargets = z.infer<typeof SaveJobTargets>;
export const SetJobTitle = z.strictObject({
  jobRoleId: Id.nullable(),
  expectedJobRoleId: Id.nullable(),
});
export const JobPage = ListJobRolesQuery.extend({
  // An explicit size applies to both lists. They have different defaults.
  limit: ListJobRolesQuery.shape.limit.removeDefault().optional(),
  targetCursor: ListJobRolesQuery.shape.cursor,
});
export const JobDetail = JobRole.extend({
  targets: z.array(Target.extend({ name: z.string() })).max(JOB_TARGET_LIMIT),
  nextTargetCursor: z.string().nullable(),
  nextCursor: z.string().nullable(),
  peopleCount: z.number().int().nonnegative(),
  people: z.array(z.object({ id: z.guid(), name: z.string() })).max(100),
});
export type JobDetail = z.infer<typeof JobDetail>;
export const PersonJob = z.object({
  title: JobRole.nullable(),
  skills: z
    .array(
      z.object({
        skillId: z.guid(),
        name: z.string(),
        level: SkillLevel.nullable(),
        target: SkillLevel.nullable(),
      }),
    )
    .max(100),
  nextCursor: z.string().nullable(),
});
export type PersonJob = z.infer<typeof PersonJob>;
export const JobSaved = z.object({ saved: z.literal(true) });
