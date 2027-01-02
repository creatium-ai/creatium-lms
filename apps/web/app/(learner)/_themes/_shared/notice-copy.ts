import type {
  NoticeChannel,
  NoticeChoiceBody,
  NoticeChoices,
  NoticeKey,
} from '@open-lms/contracts';
import type { ClientFailure } from '../../_client/learner-api';

export const NOTICES_COPY = {
  title: 'Emails and alerts',
  always: 'Emails about your sign-in always arrive.',
} as const;

/** What each switch says. */
const LABELS: Readonly<Record<NoticeKey, Readonly<Partial<Record<NoticeChannel, string>>>>> = {
  course_assigned: { email: 'Email me about new courses' },
  course_due: { email: 'Email me about due dates' },
  team_late: { email: 'Email me each week about late people on my teams' },
  team_finished: { email: 'Email me each week about who finished a course on my teams' },
  message: { phone: 'Alert my phone about new messages' },
  community: { inbox: 'Tell me about new replies in Community' },
};

export interface NoticeSwitch extends NoticeChoiceBody {
  label: string;
}

/** The ones this page has words for: a newer server may send more. */
export const switchesOf = (items: NoticeChoices['items']): NoticeSwitch[] =>
  (Object.keys(LABELS) as NoticeKey[]).flatMap((notice) =>
    (Object.entries(LABELS[notice]) as [NoticeChannel, string][]).flatMap(([channel, label]) =>
      items
        .filter((item) => item.notice === notice && item.channel === channel)
        .map(({ on }) => ({ notice, channel, on, label })),
    ),
  );

export const whyNotSaved = ({ code }: ClientFailure): string =>
  code === 'unauthenticated'
    ? 'You are signed out. Sign in again to change this.'
    : 'That was not saved. Try again.';
