import type { CourseAnnouncement } from '@open-lms/contracts';

export const ANNOUNCEMENTS_COPY = {
  title: 'Announcements',
  write: 'Write',
  none: 'Tell the people in this course what is new.',
  draft: 'People see these once the course is published.',
  unread: 'We could not load the announcements.',
  more: 'Show more',
  newTitle: 'New announcement',
  editTitle: 'Edit announcement',
  titleLabel: 'Title',
  titleHint: 'For example, New lesson this week',
  textLabel: 'Text',
  textHint: 'What should people know?',
  notify: 'Also send as a notification',
  notifyAbout: 'People in the course get it once. Later changes are not sent.',
  notifyDraft: 'Publish the course first.',
  editSent: 'The notification that was sent does not change.',
  post: 'Post',
  save: 'Save',
  cancel: 'Cancel',
  edit: 'Edit',
  remove: 'Delete',
  removeTitle: 'Delete this announcement?',
  removeBody: 'It leaves the course page.',
  removeSent: 'It leaves the course page. The notification that was sent stays.',
} as const;

const TRY_AGAIN = 'We could not tell if it was saved. It is safe to try again.';
const WRONG: Readonly<Record<string, string>> = {
  conflict: 'Someone else changed this announcement. Reload the page to see it.',
  unpublished: 'The course is not published, so nothing can be sent. Untick the notification.',
  differs:
    'It was posted before, without your last changes. Close this window, then edit it in the list.',
  gone: 'This announcement is not there any more. Reload the page.',
  limit:
    'Your company has reached its daily limit of 20 notifications. Post it without one, or try again after midnight UTC.',
  forbidden: 'You no longer have permission to change this course.',
  signed_out: 'Sign in again to go on.',
  invalid: 'Check the title and the text.',
};
export const wrongText = (kind: string): string => WRONG[kind] ?? TRY_AGAIN;

const people = (count: number): string => (count === 1 ? '1 person' : `${count} people`);
/** Nothing for who may not see the counts: the API leaves them out. */
export const sentText = (sent: CourseAnnouncement['sent']): string | null =>
  sent?.recipients === undefined || sent.opened === undefined
    ? null
    : `Sent to ${people(sent.recipients)}, ${sent.opened} opened`;
