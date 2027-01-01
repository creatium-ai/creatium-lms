import { z } from 'zod';
import { AI_PROVIDER_STATUSES } from './ai-provider.js';
import { SeenTime } from './seen-time.js';

/** What can run a company's meeting rooms. */
export const MEETING_PROVIDERS = ['bigbluebutton'] as const;
export const MeetingProviderId = z.enum(MEETING_PROVIDERS);
export type MeetingProviderId = z.infer<typeof MeetingProviderId>;

const MAX_ADDRESS = 300;
const USUAL_PATH = '/bigbluebutton';

/**
 * Where a BigBlueButton server is called, or undefined for what is no https address. `bbb-conf
 * --secret` prints it with a slash at the end, and some people paste the address of its API.
 */
export function meetingAddressOf(text: string): string | undefined {
  const url = URL.canParse(text.trim()) ? new URL(text.trim()) : undefined;
  const isPlain = url?.protocol === 'https:' && !url.username && !url.password;
  if (!url || !isPlain || url.search || url.hash) {
    return undefined;
  }
  const path = url.pathname.replace(/\/+$/, '').replace(/\/api$/, '');
  return `${url.origin}${path || USUAL_PATH}`;
}

/** As `bbb-conf --secret` prints it: one word. */
const Secret = z
  .string()
  .trim()
  .min(8, { message: 'This is too short to be the secret' })
  .max(500)
  .regex(/^[\x21-\x7e]+$/, { message: 'Paste the secret on its own, with no spaces in it' });

/** When the server was last changed, as the sender saw it. Left out, nothing is compared. */
export const MeetingServerSeen = z.strictObject({ seenChangedAt: SeenTime.optional() });

/** What to save or check. Without `secret`, the saved one is used, and only at its own address. */
export const MeetingServerBody = z.strictObject({
  ...MeetingServerSeen.shape,
  provider: MeetingProviderId.default('bigbluebutton'),
  address: z
    .string()
    .max(MAX_ADDRESS)
    .refine((text) => meetingAddressOf(text) !== undefined, {
      message: 'Give the https address of the server',
    }),
  secret: Secret.optional(),
});
export type MeetingServerBody = z.input<typeof MeetingServerBody>;

/** How the install stands, and the company's meeting server. Never its secret. */
export const MeetingServerSettings = z.object({
  status: z.enum(AI_PROVIDER_STATUSES),
  server: z
    .object({
      provider: MeetingProviderId,
      address: z.string(),
      changedAt: z.iso.datetime(),
      /** Null when that person is no longer listed. */
      changedBy: z.string().nullable(),
      /** The install lost the key that opens the secret, so it has to be entered again. */
      unreadable: z.boolean(),
    })
    .nullable(),
});
export type MeetingServerSettings = z.infer<typeof MeetingServerSettings>;

export const MEETING_CHECK_RESULTS = [
  'ok',
  /** The server answered, and does not know the secret. */
  'secret_refused',
  'unreachable',
] as const;
export const MeetingCheckResult = z.object({ result: z.enum(MEETING_CHECK_RESULTS) });
export type MeetingCheckResult = z.infer<typeof MeetingCheckResult>;
