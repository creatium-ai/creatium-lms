import { RISK_RULES, type RiskReason } from '@open-lms/contracts';

const { daysAhead, quietDays, nearDays, littleShare } = RISK_RULES;
const counted = (count: number, one: string, many: string): string =>
  `${count} ${count === 1 ? one : many}`;
const daysText = (count: number): string => counted(count, 'day', 'days');
const PERCENT = 100;

export const AT_RISK_COPY = {
  title: 'May not finish in time',
  intro: 'People with a course due soon, and why they are here.',
  teams: 'People in your teams with a course due soon, and why they are here.',
  table: 'People who may not finish in time',
  name: 'Name',
  course: 'Course',
  due: 'Due',
  why: 'Why',
  noName: 'No name',
  /** The rules as they are, so that anyone can check a row. */
  rules: `Due in the next ${daysAhead} days, and no activity for ${quietDays} days, less than ${littleShare * PERCENT}% done with ${nearDays} days left, or a failed lesson. Or late for a learning path. People who are late for a course are under Overdue.`,
  unseen: 'Learners do not see this list, and nothing is sent to them.',
  nobody: 'Everyone is on track',
  nobodyBody: 'Nobody here has a course due soon that they may miss.',
  recovered: 'That page link no longer works, so this is the first page.',
  teamGone: 'That team is gone, or you cannot see it, so every team you can see is shown.',
  pages: 'Pages of people who may not finish in time',
  rows: 'people',
  loading: 'Loading people.',
} as const;

export const rowsText = (count: number): string => counted(count, 'row', 'rows');

/** One reason in the words of the list, such as "No activity for 20 days". */
export function reasonText(reason: RiskReason): string {
  switch (reason.kind) {
    case 'late_for_path':
      return 'Late for a learning path';
    case 'not_started':
      return `Not started after ${daysText(reason.days)}`;
    case 'inactive':
      return `No activity for ${daysText(reason.days)}`;
    case 'little_done':
      return `${reason.percent}% done, ${daysText(reason.daysLeft)} left`;
    case 'failed':
      return `Failed ${counted(reason.lessons, 'lesson', 'lessons')}`;
  }
}
