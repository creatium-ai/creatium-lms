import type { CourseEmails } from '@open-lms/contracts';
import { failureOf } from '../../ai-coach/_screen/copy';
import type { EmailsResult } from './change';

export const TITLE = 'Course emails';
export const NOTE =
  'Learners get an email about a new course, 10 minutes after they get it. Only for courses they get while this is on.';
export const UNREADABLE = 'This setting could not be read. Reload to try again.';

type Problem = NonNullable<CourseEmails['problem']>;
export const PROBLEMS: Readonly<Record<Problem, string>> = {
  no_email: 'This LMS cannot send email yet.',
  no_web_address:
    'This LMS does not know its own web address, so it cannot put a link in an email. Ask whoever runs your server to set it.',
};

const peopleOf = (count: number): string => (count === 1 ? '1 person' : `${count} people`);

/** What went wrong with the emails of the last week, or nothing. */
export function troubleOf({ notSent, unsure }: Pick<CourseEmails, 'notSent' | 'unsure'>): string {
  const said = [
    notSent > 0 && `An email to ${peopleOf(notSent)} has not gone out in the last 7 days.`,
    unsure > 0 && `An email to ${peopleOf(unsure)} may not have arrived in the last 7 days.`,
  ];
  return said.filter(Boolean).join(' ');
}

export const NOT_KEPT = 'No answer came back. The switch shows what is saved now.';
export const UNKNOWN =
  'No answer came back, so whether course emails are on is not known. Reload to see.';

export function failureText(result: Exclude<EmailsResult<unknown>, { kind: 'done' }>): string {
  if (result.kind === 'cannot_send') {
    return 'This LMS can no longer send email. Reload the page.';
  }
  return result.kind === 'company_limit' ? result.message : failureOf(result.kind);
}
