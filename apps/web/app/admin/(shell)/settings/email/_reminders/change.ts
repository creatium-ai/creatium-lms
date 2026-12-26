import 'server-only';
import { RemindersBody, type Reminders } from '@open-lms/contracts';
import { changeReminders } from '../../../../../_api/reminders';
import { emailsResult, type EmailsResult } from '../_course-emails/change';

export type RemindersResult = EmailsResult<Reminders>;

/** The input is read as untrusted, like any server action's. */
export async function saveReminders(input: unknown): Promise<RemindersResult> {
  const body = RemindersBody.safeParse(input);
  return body.success ? emailsResult(await changeReminders(body.data)) : { kind: 'invalid' };
}
