import type { CourseEntry } from '@open-lms/contracts';
import type { EntryOutcome } from './actions';

export const ENTRIES_COPY = {
  title: 'Entries',
  filter: 'Show',
  waiting: 'Waiting',
  shown: 'In the list',
  search: 'Search entries',
  noneWaiting: 'Nothing waits for approval.',
  noneShown: 'Nobody has added an entry yet.',
  notFound: 'No entry matches.',
  unread: 'The entries could not be loaded.',
  retry: 'Try again',
  more: 'Show more',
  loading: 'Loading',
  approve: 'Approve',
  approving: 'Approving',
  remove: 'Remove',
  removeTitle: 'Remove this entry?',
  removeBody: 'It is deleted for everyone and cannot come back.',
  noName: 'Name not given',
  private: 'Stays private. Others in the course do not see it.',
} as const;

const FAILED = 'That did not work. Try again.';
const TROUBLE: Readonly<Partial<Record<EntryOutcome['kind'], string>>> = {
  not_published: 'Publish the course to approve this.',
  conflict: 'Its writer changed this entry. This is what it says now.',
  gone: 'This entry was already removed.',
  signed_out: 'You are signed out. Sign in and try again.',
  forbidden: 'You can no longer do this.',
};
export const troubleOf = (kind: EntryOutcome['kind'] | 'lost'): string =>
  (kind === 'lost' ? undefined : TROUBLE[kind]) ?? FAILED;

export const writerOf = ({ person }: CourseEntry): string => person ?? ENTRIES_COPY.noName;
export const saidApproved = (name: string, isPrivate = false): string =>
  `The entry of ${name} is ${isPrivate ? 'approved and stays private' : 'in the list'}.`;
export const saidRemoved = (name: string): string => `The entry of ${name} is removed.`;
