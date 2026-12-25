import type { LozengeTone } from '@open-lms/maker-ui';
import type { ListProblem } from '../_list/load';
import type { LearnerStatus } from './model';

export const LEARNERS_COPY = {
  title: 'Learners',
  intro:
    'Everyone enrolled in this course now or before, first enrolled first, with how far they are.',
  /** On the page of the course itself, which says the rest. */
  introShort: 'Everyone enrolled, now or before.',
  introTeams:
    'The people in your teams who are or were enrolled in this course, first enrolled first, with how far they are.',
  table: 'Learners of this course',
  pages: 'Pages of learners',
  emptyTitle: 'Nobody is enrolled yet',
  emptyCanEnrol: 'Enroll people, and their progress shows here.',
  emptyReadOnly: 'Progress shows here once people are enrolled.',
  hidden:
    'Your role manages courses. Admins enroll people, and admins and managers see who is enrolled and how far they are.',
  remove: 'Remove',
  enrolAgain: 'Enroll again',
  removed: 'Removed',
  notYet: 'Not yet',
  noDate: '—',
  alreadyRemoved: 'This person was no longer enrolled, or the course was deleted.',
  keptByRule:
    'This course is assigned to a group or team they are in, or to everyone. To remove them, change who it is assigned to, or the group or team they are in. If it is assigned to nobody, a learning path from before gives it to them, and whoever runs your LMS can take that away.',
  // The API gives one code for both.
  notRemoved:
    'Either the course is assigned to a group or team they are in, or another change was being made at that moment. Try again, and if they stay, change who it is assigned to, or the group or team they are in.',
  removeBody:
    'They can no longer open the course. What they did so far is kept, and comes back if you enroll them again.',
} as const;

export const STATUS_TONE: Readonly<Record<LearnerStatus, LozengeTone>> = {
  completed: 'success',
  in_progress: 'info',
  not_started: 'neutral',
};

export const learnersCount = (count: number): string =>
  count === 1 ? '1 learner on this page' : `${count} learners on this page`;

export const removeTitle = (name: string, course: string): string =>
  `Remove ${name} from ${course}?`;

export function learnersProblem(problem: ListProblem): string {
  switch (problem.kind) {
    case 'session':
      return 'Your session has changed. Reload the page to sign in again.';
    case 'forbidden':
      return 'You can no longer see who is enrolled. Your roles may have changed.';
    case 'unavailable':
      return 'The LMS could not be reached, so learners are not shown. Check your connection, then reload.';
    default:
      return problem.kind === 'error' && problem.requestId
        ? `Learners could not be shown. Reload the page. Reference ${problem.requestId}.`
        : 'Learners could not be shown. Reload the page.';
  }
}
