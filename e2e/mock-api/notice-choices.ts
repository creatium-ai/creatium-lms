// The emails and alerts a person gets: `GET` and `PUT /me/notice-choices`, by the real API's rules.
import { NoticeChoiceBody, type NoticeChoices } from '@open-lms/contracts';
import { NOT_VALID, ok, type Answer } from './learning.ts';
import type { Session } from './sessions.ts';

/** Their company sends both emails, and they have the phone app. */
export const newNotices = (): NoticeChoices['items'] => [
  { notice: 'course_assigned', channel: 'email', on: true },
  { notice: 'course_due', channel: 'email', on: true },
  { notice: 'message', channel: 'phone', on: true },
];

export const readNotices = ({ notices }: Session): Answer => ok<NoticeChoices>({ items: notices });

export function chooseNotice(session: Session, input: unknown): Answer {
  if (session.failNotices > 0) {
    session.failNotices -= 1;
    return { ok: false, failure: { status: 500, code: 'internal' } };
  }
  const body = NoticeChoiceBody.safeParse(input);
  if (!body.success) {
    return NOT_VALID;
  }
  const { notice, channel, on } = body.data;
  session.notices = session.notices.map((item) =>
    item.notice === notice && item.channel === channel ? { ...item, on } : item,
  );
  return readNotices(session);
}
