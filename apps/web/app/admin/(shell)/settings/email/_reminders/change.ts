import 'server-only';
import { RemindersBody, type Reminders } from '@open-lms/contracts';
import { changeReminders, fetchReminders } from '../../../../../_api/reminders';
import { emailsResult, type EmailsResult } from '../_course-emails/change';

export type RemindersResult =
  | EmailsResult<Reminders>
  /** Someone else changed them after the page was opened. Nothing was saved, `emails` is what stands. */
  | { kind: 'changed'; emails: Reminders };

/** The input is read as untrusted, like any server action's. */
export async function saveReminders(input: unknown): Promise<RemindersResult> {
  const body = RemindersBody.safeParse(input);
  if (!body.success) {
    return { kind: 'invalid' };
  }
  const answer = await changeReminders(body.data);
  if (answer.ok || answer.kind !== 'conflict' || !answer.paths?.includes('was')) {
    return emailsResult(answer);
  }
  const now = emailsResult(await fetchReminders());
  return now.kind === 'done' ? { ...now, kind: 'changed' } : now;
}

/** The reminders as they are saved now, for after a change whose answer was lost. */
export async function readReminders(): Promise<Reminders | null> {
  const now = emailsResult(await fetchReminders());
  return now.kind === 'done' ? now.emails : null;
}
