import 'server-only';
import { CourseEmailsBody, type CourseEmails } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import type { ApiResult } from '../../../../../_api/admin-call';
import { changeCourseEmails } from '../../../../../_api/course-emails';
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
