'use server';

import type { Reminders } from '@open-lms/contracts';
import { readReminders, saveReminders, type RemindersResult } from './change';

// A server action, so Next.js checks that a call comes from this site before it runs.
export async function changeRemindersAction(input: unknown): Promise<RemindersResult> {
  return saveReminders(input);
}

export async function readRemindersAction(): Promise<Reminders | null> {
  return readReminders();
}
