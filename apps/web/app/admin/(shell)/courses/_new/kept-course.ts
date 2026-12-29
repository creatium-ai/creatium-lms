import { LinkCompletionRule } from '@open-lms/contracts';
import { z } from 'zod';
import { FORM_KINDS, type FormValues } from '../_form/course-form';
import type { Edit } from '../_modules/edit';
import { forgetKept, keep, readKept } from '../_modules/kept';
import { KeptEdit } from '../_modules/kept-edit';
import { STEPS, type Step } from './steps';

/** Where this tab keeps a new course until it is saved. The number changes with the shape. */
export const KEPT_COURSE_KEY = 'open-lms.new-course.v3';

/** A try to make the course whose answer never came. */
export type SentCourse =
  | { title: string; at: number }
  | {
      /** The same for every try, so the course is made once. */
      key: string;
      /** What each try sent. Any of them may be what the course has. */
      tries: FormValues[];
    };

/** Only keyed saves can be replayed directly. Older tabs need a draft lookup first. */
export const keyedTry = (sent: SentCourse | null | undefined) =>
  sent && 'key' in sent ? sent : undefined;

/** A new course as far as it was typed, and the step it was left on. */
export interface KeptCourse {
  step: Step;
  values: FormValues;
  edit: Edit;
  /** Set when no answer came: the course may be there. */
  sent?: SentCourse;
  /** Set once it is there. Saving again changes that course and makes no second one. */
  courseId?: string;
  /** The person's own picture was chosen. A file is too big to keep, so it has to be chosen again. */
  hadPicture?: boolean;
}

interface Person {
  id: string;
  organisationId: string;
}

/** Whose course it is: one person in one organisation. */
export const ownerOf = ({ id, organisationId }: Person): string => `${organisationId}:${id}`;

const Typed = z.string();

const Values = z.object({
  title: Typed,
  description: Typed,
  // One kept before there were any has none.
  objectives: Typed.default(''),
  category: Typed,
  coverPhoto: Typed.default(''),
  url: Typed,
  kind: z.enum(FORM_KINDS),
  completionRule: LinkCompletionRule,
  minutes: Typed,
  seconds: Typed,
  percent: Typed,
  inOrder: z.boolean().optional(),
});

const Shape = z.object({
  owner: Typed,
  sent: z
    .object({ key: z.guid(), tries: z.array(Values).default([]) })
    .or(z.object({ title: Typed, at: z.number() }))
    .optional()
    .catch(undefined),
  courseId: Typed.optional(),
  hadPicture: z.boolean().optional(),
  step: z.enum(STEPS),
  edit: KeptEdit,
  values: Values,
}) satisfies z.ZodType<KeptCourse>;

export const forgetKeptCourse = (): void => forgetKept(KEPT_COURSE_KEY);

export function keepCourse(owner: string, course: KeptCourse): void {
  const { step, values, edit, sent, courseId, hadPicture } = course;
  const kept: KeptCourse & { owner: string } = {
    owner,
    step,
    values,
    edit,
    sent,
    courseId,
    hadPicture,
  };
  keep(KEPT_COURSE_KEY, kept);
}

/** What this person kept, or null. */
export function readKeptCourse(owner: string): KeptCourse | null {
  const kept = readKept(KEPT_COURSE_KEY, Shape, owner);
  if (!kept) {
    return null;
  }
  const { owner: _, ...course } = kept;
  return course;
}
