import 'server-only';
import { CourseEmailsBody, type CourseEmails } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import type { ApiResult } from '../../../../../_api/admin-call';
import { changeCourseEmails, fetchCourseEmails } from '../../../../../_api/course-emails';
import { pictureFailure, type PictureFailure } from '../../../brand/_screen/change';

/** What came of a change to one kind of emails to learners. */
export type EmailsResult<Emails> =
  /** `emails` is how it is now. */
  | { kind: 'done'; emails: Emails }
  /** Email was taken away on this LMS after the page was opened. */
  | { kind: 'cannot_send' }
  | PictureFailure;
export type CourseEmailsResult = EmailsResult<CourseEmails>;

export function emailsResult<Emails>(answer: ApiResult<Emails>): EmailsResult<Emails> {
  if (!answer.ok) {
    return answer.kind === 'conflict' && answer.paths?.includes('problem')
      ? { kind: 'cannot_send' }
      : pictureFailure(answer);
  }
  revalidatePath('/admin/settings/email');
  return { kind: 'done', emails: answer.data };
}

/** The input is read as untrusted, like any server action's. */
export async function changeEmails(input: unknown): Promise<CourseEmailsResult> {
  const body = CourseEmailsBody.safeParse(input);
  return body.success ? emailsResult(await changeCourseEmails(body.data)) : { kind: 'invalid' };
}

/** The setting as it is saved now, for after a change whose answer was lost. */
export async function readEmails(): Promise<CourseEmails | null> {
  const answer = await fetchCourseEmails();
  if (!answer.ok) {
    return null;
  }
  // A change whose answer was lost did not get this far: Back would show the page from before it.
  revalidatePath('/admin/settings/email');
  return answer.data;
}
