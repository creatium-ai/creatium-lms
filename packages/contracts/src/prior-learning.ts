import { z } from 'zod';
import { ContentUrl } from './courses/content.js';
import { manyLines, NO_CONTROL, oneLine } from './courses/course.js';
import { canBeSeen, NOT_SEEN } from './seen-name.js';
import { NO_HALF_CHARACTER, wholeCharacters } from './whole-characters.js';

const MIB = 1024 ** 2;

export const PRIOR_LEARNING_LIMITS = {
  /** Certificates of one person. */
  items: 50,
  text: 200,
  reason: 500,
  fileBytes: 5 * MIB,
  /** All files of one person. They go along in the file of their data, which has a limit too. */
  allFileBytes: 20 * MIB,
} as const;

export const PRIOR_LEARNING_FILE_TYPES = ['application/pdf', 'image/png', 'image/jpeg'] as const;
export const PriorLearningFileType = z.enum(PRIOR_LEARNING_FILE_TYPES);
export type PriorLearningFileType = z.infer<typeof PriorLearningFileType>;

/** What its bytes said the file is, once it is kept. */
export const KeptPriorFile = z.strictObject({ type: PriorLearningFileType });
export type KeptPriorFile = z.infer<typeof KeptPriorFile>;

const Id = z.guid().toLowerCase();
const Count = z.int().nonnegative();
const Timestamp = z.iso.datetime({ offset: true });
const Text = z
  .string()
  .trim()
  .min(1)
  .max(PRIOR_LEARNING_LIMITS.text)
  .refine(oneLine, NO_CONTROL)
  .refine(wholeCharacters, NO_HALF_CHARACTER)
  .refine(canBeSeen, NOT_SEEN);
const Reason = z
  .string()
  .trim()
  .min(1, 'Say why')
  .max(PRIOR_LEARNING_LIMITS.reason)
  .refine(manyLines, NO_CONTROL)
  .refine(wholeCharacters, NO_HALF_CHARACTER)
  .refine(canBeSeen, NOT_SEEN);
/** Other people open it, so https and nothing else. */
const Link = ContentUrl.refine(
  (value) => value.startsWith('https://'),
  'Give an address that starts with https://',
);

const FIRST_DAY = '1900-01-01';
const DAY_MS = 24 * 60 * 60 * 1000;
/** The latest day it is anywhere just now: the sender can be ahead of this server. */
const lastDay = (): string => new Date(Date.now() + DAY_MS).toISOString().slice(0, 10);

export const PriorLearningParams = z.strictObject({ priorLearningId: Id });
export const PersonPriorLearningParams = z.strictObject({ id: Id, priorLearningId: Id });

/** What a learner says of a certificate from elsewhere. A file is sent after it. */
export const NewPriorLearning = z
  .strictObject({
    title: Text,
    issuer: Text,
    issuedOn: z.iso
      .date()
      .refine((day) => day >= FIRST_DAY && day <= lastDay(), 'Give a day that has been'),
    expiresOn: z.iso.date().nullable().default(null),
    link: Link.nullable().default(null),
  })
  .refine(({ issuedOn, expiresOn }) => expiresOn === null || expiresOn >= issuedOn, {
    path: ['expiresOn'],
    message: 'It cannot end before it begins',
  });
export type NewPriorLearning = z.infer<typeof NewPriorLearning>;

export const PriorLearning = z.strictObject({
  id: z.guid(),
  title: z.string(),
  issuer: z.string(),
  issuedOn: z.iso.date(),
  expiresOn: z.iso.date().nullable(),
  link: z.string().nullable(),
  file: z.strictObject({ type: PriorLearningFileType, bytes: Count }).nullable(),
  state: z.enum(['waiting', 'accepted', 'declined']),
  reason: z.string().nullable(),
  /** The name of who reviewed it last. Null: nobody yet, or they are not here any more. */
  reviewedBy: z.string().nullable(),
  reviewedAt: Timestamp.nullable(),
  addedAt: Timestamp,
  revision: Count,
});
export type PriorLearning = z.infer<typeof PriorLearning>;

export const MyPriorLearning = z.strictObject({ items: z.array(PriorLearning) });
export type MyPriorLearning = z.infer<typeof MyPriorLearning>;

/** After one was added: its id too, as two can be added at the same moment. */
export const AddedPriorLearning = MyPriorLearning.extend({ added: z.guid() });
export type AddedPriorLearning = z.infer<typeof AddedPriorLearning>;

export const PersonPriorLearning = MyPriorLearning.extend({
  /** False for one's own, and for somebody who only audits. */
  canReview: z.boolean(),
});
export type PersonPriorLearning = z.infer<typeof PersonPriorLearning>;

/** What the reviewer saw. Refused (409) when it is another by now. */
const seen = { revision: Count };
/**
 * It is shown as learning from elsewhere either way. It completes no course and changes no skill
 * level.
 */
export const PriorLearningReview = z.discriminatedUnion('decision', [
  z.strictObject({ ...seen, decision: z.literal('accept'), reason: Reason.optional() }),
  z.strictObject({ ...seen, decision: z.literal('decline'), reason: Reason }),
]);
export type PriorLearningReview = z.infer<typeof PriorLearningReview>;
