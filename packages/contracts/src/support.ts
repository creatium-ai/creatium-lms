import { z } from 'zod';

export const SUPPORT_SUBJECT_MAX = 150;
export const SUPPORT_MESSAGE_MAX = 5000;

/** A question for whoever runs the LMS. The reply goes to the signed-in person's own address. */
export const SupportRequestBody = z.strictObject({
  subject: z
    .string()
    .trim()
    .min(1, 'Add a subject')
    .max(SUPPORT_SUBJECT_MAX)
    .regex(/^[^\r\n\0]*$/, 'Give the subject on one line'),
  message: z
    .string()
    .trim()
    .min(1, 'Add a message')
    .max(SUPPORT_MESSAGE_MAX)
    .regex(/^[^\0]*$/, 'Remove the characters that cannot be read'),
});
export type SupportRequestBody = z.infer<typeof SupportRequestBody>;

export const SupportRequest = z.object({
  id: z.guid(),
  subject: z.string(),
  createdAt: z.iso.datetime(),
  /** False when it was kept but the email did not go out. */
  sent: z.boolean(),
});
export type SupportRequest = z.infer<typeof SupportRequest>;

/** What the install offers for money. Its own words and price: nothing is paid in the LMS. */
export const PaidSupport = z.object({
  price: z.string(),
  includes: z.array(z.string()),
});
export type PaidSupport = z.infer<typeof PaidSupport>;

export const Support = z.object({
  /** Where to write. Only given while the LMS cannot send email itself. */
  writeTo: z.string().optional(),
  /** Left out where the install offers none. */
  paid: PaidSupport.optional(),
  /** The whole company's, newest first. */
  requests: z.array(SupportRequest),
});
export type Support = z.infer<typeof Support>;

export const SupportRequestSaved = z.object({
  request: SupportRequest,
  /** Given when the email did not go out, so the person can write there. */
  writeTo: z.string().optional(),
});
export type SupportRequestSaved = z.infer<typeof SupportRequestSaved>;
