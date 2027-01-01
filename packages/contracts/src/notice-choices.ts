import { z } from 'zod';

/** What a person may turn off for themselves. Sign-in emails, codes and invites are not in it. */
export const NoticeKey = z.enum([
  'course_assigned',
  'course_due',
  'team_late',
  'team_finished',
  'message',
  'community',
]);
export type NoticeKey = z.infer<typeof NoticeKey>;

export const NoticeChannel = z.enum(['email', 'phone', 'inbox']);
export type NoticeChannel = z.infer<typeof NoticeChannel>;

/** The way each one goes out. `inbox` is the list of notifications on the person's own pages. */
export const NOTICE_CHANNELS: Readonly<Record<NoticeKey, readonly NoticeChannel[]>> = {
  course_assigned: ['email'],
  course_due: ['email'],
  team_late: ['email'],
  team_finished: ['email'],
  message: ['phone'],
  community: ['inbox'],
};

/** One press of one switch. The others stay as they are. */
export const NoticeChoiceBody = z
  .strictObject({ notice: NoticeKey, channel: NoticeChannel, on: z.boolean() })
  .refine(({ notice, channel }) => NOTICE_CHANNELS[notice].includes(channel), {
    path: ['channel'],
    message: 'It is not sent this way',
  });
export type NoticeChoiceBody = z.infer<typeof NoticeChoiceBody>;

/**
 * What the person gets and may turn off. What their company does not send is left out. The names are
 * plain text, so a page from before a new notice still reads the others.
 */
export const NoticeChoices = z.object({
  items: z.array(z.object({ notice: z.string(), channel: z.string(), on: z.boolean() })),
});
export type NoticeChoices = z.infer<typeof NoticeChoices>;
