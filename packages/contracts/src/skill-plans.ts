import { z } from 'zod';
import { SkillLevel } from './learner/skills.js';
import { plainText } from './plain-text.js';

export const SKILL_PLAN_LIMITS = {
  note: 1000,
  /** The newest lines of the history that one answer holds. */
  entries: 50,
  /** Plans, and skills to choose from, in one answer. */
  skills: 200,
} as const;

const Id = z.guid().toLowerCase();
const Count = z.int().nonnegative();
const Note = plainText(SKILL_PLAN_LIMITS.note, 'Write a note');

export const SkillPlanParams = z.strictObject({ id: Id, skillId: Id });

/** What the sender saw; 0 for no plan yet. Refused (409) when it is another by now. */
const seen = { revision: Count };
const Offer = z.strictObject({
  ...seen,
  step: z.literal('target'),
  targetLevel: SkillLevel,
  note: Note.optional(),
});
const Agree = z.strictObject({ ...seen, step: z.literal('agree') });
const AddNote = z.strictObject({ ...seen, step: z.literal('note'), note: Note });
const End = z.strictObject({ ...seen, step: z.literal('end') });

/** What a learner can do with their own plan. No step of anybody changes a level. */
export const MySkillPlanStep = z.discriminatedUnion('step', [Offer, Agree, AddNote]);
export type MySkillPlanStep = z.infer<typeof MySkillPlanStep>;

/** What the person who reviews it can do. */
export const SkillPlanStep = z.discriminatedUnion('step', [Offer, Agree, AddNote, End]);
export type SkillPlanStep = z.infer<typeof SkillPlanStep>;

const Side = z.enum(['learner', 'reviewer']);
const Level = SkillLevel.nullable();

export const SkillPlanSummary = z.strictObject({
  skill: z.strictObject({ id: z.guid(), name: z.string() }),
  targetLevel: SkillLevel,
  /** `offered`: one side named the target, and the other has to agree. */
  state: z.enum(['offered', 'agreed', 'ended']),
  offeredBy: Side,
  /** The level now, which only scores change. */
  level: Level,
  revision: Count,
});
export type SkillPlanSummary = z.infer<typeof SkillPlanSummary>;

/** One line of the history. It is never changed. */
export const SkillPlanEntry = z.strictObject({
  number: Count,
  step: z.enum(['target', 'agree', 'note', 'end']),
  by: Side,
  name: z.string().nullable(),
  targetLevel: SkillLevel,
  /** The level on that day, and for a note the courses finished for the skill by then. */
  level: Level,
  courses: z.array(z.string()),
  note: z.string().nullable(),
  at: z.iso.datetime({ offset: true }),
});
export type SkillPlanEntry = z.infer<typeof SkillPlanEntry>;

export const SkillPlan = SkillPlanSummary.extend({
  /** The newest first. */
  entries: z.array(SkillPlanEntry),
  /** There are older ones, which are not here. */
  more: z.boolean(),
});
export type SkillPlan = z.infer<typeof SkillPlan>;

/** Null: there is none for this skill. */
export const SkillPlanAnswer = z.strictObject({ plan: SkillPlan.nullable() });
export type SkillPlanAnswer = z.infer<typeof SkillPlanAnswer>;

export const PersonSkillPlans = z.strictObject({
  plans: z.array(SkillPlanSummary),
  /** The skills of the person that have no plan yet. */
  skills: z.array(z.strictObject({ id: z.guid(), name: z.string() })),
  /** False for one's own plans, and for somebody who only audits. */
  canChange: z.boolean(),
});
export type PersonSkillPlans = z.infer<typeof PersonSkillPlans>;
