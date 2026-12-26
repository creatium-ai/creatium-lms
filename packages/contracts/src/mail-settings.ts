import { z } from 'zod';

const fields = {
  host: z.string().trim().min(1, 'Give the mail server name').max(255),
  port: z.int().min(1).max(65535),
  secure: z.boolean(),
  username: z
    .string()
    .trim()
    .max(320)
    .regex(/^[^\r\n\0]*$/, 'Give the user name on one line'),
  fromName: z
    .string()
    .trim()
    .max(200)
    .regex(/^[^<>\r\n\0]*$/, 'Give the sender name on its own'),
  fromAddress: z.string().trim().max(320).pipe(z.email('Give one email address for the sender')),
};

/** What to save or try. A blank password keeps the one for this server and user name. */
export const MailSettingsBody = z.strictObject({
  ...fields,
  password: z.string().max(1000).optional(),
});
export type MailSettingsBody = z.infer<typeof MailSettingsBody>;

/**
 * What the admin saw before the change: the settings' `savedAt`, or `none` when nothing was saved.
 * The change is refused when that is no longer so. Left out, nothing is compared.
 */
export const MailSettingsSeen = z.strictObject({
  savedAt: z.union([z.literal('none'), z.iso.datetime()]).optional(),
});
export type MailSettingsSeen = z.infer<typeof MailSettingsSeen>;

/** Only a server saved here has details an admin can read. Never the password. */
export const MailSettings = z.object({
  source: z.enum(['server', 'saved', 'none']),
  settings: z
    .object({
      ...fields,
      /** A blank password keeps this one. */
      hasPassword: z.boolean(),
      /** One was saved, but the install's key no longer opens it. */
      passwordLost: z.literal(true).optional(),
      /** Sent along with a change, so that it goes over nothing newer. */
      savedAt: z.iso.datetime().optional(),
    })
    .optional(),
  /** The install has no key to seal a password with, so nothing can be saved here. */
  needsKey: z.literal(true).optional(),
});
export type MailSettings = z.infer<typeof MailSettings>;

/** One of a few reasons, as the mail server's own words can contain private details. */
export const MailTestResult = z.object({
  result: z.enum(['ok', 'sign_in_refused', 'unreachable', 'sender_refused', 'other']),
});
export type MailTestResult = z.infer<typeof MailTestResult>;
