import { z } from 'zod';
import { canBeSeen, NOT_SEEN } from '../seen-name.js';
import { CourseParams, manyLines, NO_CONTROL, oneLine } from './course.js';

export const MAX_TERM_LENGTH = 80;
export const MAX_MEANING_LENGTH = 400;
/** What one course explains. All of it is read at once, also to mark the words in a page. */
export const MAX_GLOSSARY_TERMS = 200;
/** What one person can have waiting for an author in one course, and send to it in a day. */
export const MAX_WAITING_TERMS = 5;
export const MAX_TERMS_A_DAY = 10;
/** An author decides on the oldest first. The next ones come as these are done. */
export const WAITING_TERMS_SHOWN = 50;

const id = z.guid();
/** Plain text, and nothing else: no part of it is ever read as HTML or as a link. */
const words = {
  term: z
    .string()
    .trim()
    .min(1)
    .max(MAX_TERM_LENGTH)
    .refine(oneLine, NO_CONTROL)
    .refine(canBeSeen, NOT_SEEN),
  meaning: z
    .string()
    .trim()
    .min(1)
    .max(MAX_MEANING_LENGTH)
    .refine(manyLines, NO_CONTROL)
    .refine(canBeSeen, NOT_SEEN),
};

/** `id` is made by the caller, so asking again after a lost answer adds nothing twice. */
export const NewTermBody = z.strictObject({ id: id.toLowerCase(), ...words });
export type NewTermBody = z.infer<typeof NewTermBody>;

/** Saves a term as people read it. For one that waits, this is what accepts it. */
export const SaveTermBody = z.strictObject({
  ...words,
  /** What the author saw, and whether it still waited. */
  was: z.strictObject({
    term: z.string().max(MAX_TERM_LENGTH),
    meaning: z.string().max(MAX_MEANING_LENGTH),
    waiting: z.boolean(),
  }),
});
export type SaveTermBody = z.infer<typeof SaveTermBody>;

export const GlossarySettings = z.strictObject({ suggestions: z.boolean() });
export type GlossarySettings = z.infer<typeof GlossarySettings>;

export const TermParams = CourseParams.extend({ termId: id });
export type TermParams = z.infer<typeof TermParams>;

export const GlossaryTerm = z.object({ id, term: z.string(), meaning: z.string() });
export type GlossaryTerm = z.infer<typeof GlossaryTerm>;

/** For those who may change the course. It does not say who suggested a term. */
export const CourseGlossary = z.object({
  /** Whether people in the course can suggest terms. Off until an author turns it on. */
  suggestions: z.boolean(),
  terms: z.array(GlossaryTerm),
  waiting: z.array(GlossaryTerm),
  waitingCount: z.int().nonnegative(),
});
export type CourseGlossary = z.infer<typeof CourseGlossary>;

/** For a learner: what was accepted, and what they suggested themselves. */
export const MyGlossary = z.object({
  suggestions: z.boolean(),
  terms: z.array(GlossaryTerm),
  mine: z.array(GlossaryTerm.extend({ declined: z.boolean() })),
});
export type MyGlossary = z.infer<typeof MyGlossary>;
