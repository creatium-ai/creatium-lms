import { z } from 'zod';
import { PictureBody } from '../brand.js';

/** Only a tab that started a manual order asks for its temporary preview. */
export const MadePictureQuery = z.strictObject({ orderId: z.guid().optional() });

/** Why there is no made picture. None of them repeats what the provider said. */
export const MADE_PICTURE_PROBLEMS = [
  /** The company has no OpenAI key here, or this server may not use one. */
  'not_set_up',
  /** The company made as many as it may in a day. */
  'day_limit',
  'key_refused',
  /** The key works, but not for the picture model. */
  'no_model_access',
  /** Too many requests at the provider, or no credit left. */
  'limit_reached',
  /** The provider did not take what the course is about. */
  'not_accepted',
  /** No answer in time. */
  'unreachable',
  /** The company's storage is full. */
  'no_room',
  /** Somebody chose another picture meanwhile, and that one stays. */
  'replaced',
  'failed',
] as const;
export const MadePictureProblem = z.enum(MADE_PICTURE_PROBLEMS);
export type MadePictureProblem = z.infer<typeof MadePictureProblem>;

/** Where the last picture made for a course stands. `problem` is set when it `failed`. */
export const MadePicture = z.object({
  /** One can be made: this company has its own key for it. */
  available: z.boolean(),
  state: z.enum(['none', 'making', 'made', 'failed']),
  problem: MadePictureProblem.nullable(),
  orderId: z.guid().optional(),
  preview: PictureBody.optional(),
});
export type MadePicture = z.infer<typeof MadePicture>;

export const CoursePictureSettingsBody = z.strictObject({
  /** Makes a picture for each new course nobody chose one for. Off until an admin turns it on. */
  forNewCourses: z.boolean(),
});
export type CoursePictureSettingsBody = z.infer<typeof CoursePictureSettingsBody>;

export const CoursePictureSettings = CoursePictureSettingsBody.extend({
  /** An OpenAI key is saved, and this server may use it. */
  available: z.boolean(),
  /** The most pictures the company makes in a day. */
  perDay: z.number().int(),
});
export type CoursePictureSettings = z.infer<typeof CoursePictureSettings>;
