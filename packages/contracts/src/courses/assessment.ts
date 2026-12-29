import { z } from 'zod';

export const SKILL_IDS_MAX = 100;
export const skillIds = z
  .array(z.uuid())
  .max(SKILL_IDS_MAX)
  .refine((ids) => new Set(ids).size === ids.length, 'Choose each skill once')
  .optional();

export const ltiAssessment = { activity: z.literal('assessment').optional(), skillIds };
export const validSkills = (input: { activity?: string; skillIds?: string[] }) =>
  input.skillIds === undefined || input.activity === 'assessment';
export const assessmentOnly = { path: ['skillIds'], message: 'Only assessments can check skills' };
