import type { CourseWiki } from '@open-lms/contracts';

export const WIKI_COPY = {
  title: 'Course wiki',
  write: 'Write',
  edit: 'Edit',
  none: 'One page that all authors of this course keep up to date. Learners only read it.',
  empty: 'Learners see it once something is written.',
  draft: 'Learners see it once the course is published.',
  live: 'Learners see every change right away.',
  unread: 'We could not load the wiki.',
} as const;

export function noteOf(page: CourseWiki['page'], published: boolean): string {
  if (page === null) {
    return WIKI_COPY.none;
  }
  if (page.isEmpty) {
    return WIKI_COPY.empty;
  }
  return published ? WIKI_COPY.live : WIKI_COPY.draft;
}

const WRONG: Readonly<Record<string, string>> = {
  not_found: 'This course is not there any more. Reload the page.',
  forbidden: 'You no longer have permission to change this course.',
  signed_out: 'Sign in again to go on.',
};
export const wrongText = (kind: string): string =>
  WRONG[kind] ?? 'The wiki did not open. Try again.';
