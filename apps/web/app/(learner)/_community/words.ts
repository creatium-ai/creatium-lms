import type { CommunityAuthor } from '@open-lms/contracts';

export const TITLE = 'Community';
/** The same page for the posts of one course. */
export const DISCUSSION = 'Discussion';
export const NO_NAME = 'Someone';
const FORMER = 'Former member';
export const nameOf = (author: CommunityAuthor): string =>
  author === null ? FORMER : (author.name ?? NO_NAME);

export const repliesText = (count: number): string =>
  count === 0 ? 'No replies' : `${count} ${count === 1 ? 'reply' : 'replies'}`;

/** How a change can end. `gone`: it was deleted, or the person can't open it any more. */
export type Ending = 'done' | 'limit' | 'gone' | 'changed' | 'closed' | 'full' | 'failed';
export const WHY: Readonly<Record<Exclude<Ending, 'done'>, string>> = {
  limit: 'That was a lot at once. Try again later.',
  gone: 'This is no longer here.',
  changed: 'You changed this somewhere else. Copy your text, then reload the page.',
  closed: 'This post is closed for new replies.',
  full: 'Three posts are pinned already. Unpin one first.',
  failed: 'That did not work. Try again.',
};

const CONTROL = /[^\P{Cc}\n\t]/gu;
/** What somebody pasted, without the hidden characters that no text needs. */
export const cleaned = (text: string): string => text.replaceAll('\r\n', '\n').replace(CONTROL, '');
