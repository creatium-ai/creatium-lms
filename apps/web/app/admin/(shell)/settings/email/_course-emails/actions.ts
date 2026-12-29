'use server';

import type { CourseEmails } from '@open-lms/contracts';
import { changeEmails, type CourseEmailsResult, readEmails } from './change';

// A server action, so Next.js checks that a call comes from this site before it runs.
export async function changeCourseEmailsAction(input: unknown): Promise<CourseEmailsResult> {
  return changeEmails(input);
}

export async function readCourseEmailsAction(): Promise<CourseEmails | null> {
  return readEmails();
}
