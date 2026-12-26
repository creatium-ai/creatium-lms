import type { ListProblem } from '../_list/load';

export const LEARNERS_COPY = {
  title: 'Learners',
  table: 'Learners of this course',
  /** Above the list: people who were removed stay in it. */
  everyone: 'Everyone enrolled, now or before.',
  teams: 'People of your teams who are enrolled, now or before.',
  pages: 'Pages of learners',
  emptyTitle: 'Nobody is enrolled yet',
  emptyCanEnrol: 'Enroll people, and their progress shows here.',
  emptyReadOnly: 'Progress shows here once people are enrolled.',
  hidden:
    'Your role manages courses. Admins enroll people, and admins and managers see who is enrolled and how far they are.',
  name: 'Name',
  progress: 'Progress',
  due: 'Due',
  /** After a date: "15 Dec 2026, overdue". */
  overdue: 'overdue',
  lastActive: 'Last active',
  timeSpent: 'Time spent',
  enrolled: 'Enrolled',
  score: 'Score',
  scores: 'Scores',
  showFewer: 'Show fewer',
  nothingYet: 'None',
  remove: 'Remove',
  removeFromCourse: 'Remove from course',
  enrolAgain: 'Enroll again',
  removed: 'Removed',
  alreadyRemoved: 'This person was no longer enrolled, or the course was deleted.',
  keptByRule:
    'This course is assigned to a group or team they are in, to everyone, or to people who finish a course that they finished. To remove them, change who it is assigned to, or the group or team they are in. If it is assigned to nobody, a learning path from before gives it to them, and whoever runs your LMS can take that away.',
  // The API gives one code for both.
  notRemoved:
    'Either the course is assigned to a group or team they are in, or comes after a course they finished, or another change was being made at that moment. Try again, and if they stay, change who it is assigned to, or the group or team they are in.',
  removeBody:
    'They can no longer open the course. What they did so far is kept, and comes back if you enroll them again.',
} as const;

export const learnersCount = (count: number): string =>
  count === 1 ? '1 learner on this page' : `${count} learners on this page`;

export const showAllScores = (count: number): string => `Show all ${count}`;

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
