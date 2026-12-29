import { z } from 'zod';

export const SKILL_IDS_MAX = 100;
const skillIds = z
  .array(z.uuid())
  .max(SKILL_IDS_MAX)
  .refine((ids) => new Set(ids).size === ids.length, 'Choose each skill once')
  .optional();

export const ltiAssessment = { activity: z.literal('assessment').optional(), skillIds };
