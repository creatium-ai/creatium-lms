'use server';

import { changeEmails, type CourseEmailsResult } from './change';

// A server action, so Next.js checks that a call comes from this site before it runs.
export async function changeCourseEmailsAction(input: unknown): Promise<CourseEmailsResult> {
  return changeEmails(input);
}
