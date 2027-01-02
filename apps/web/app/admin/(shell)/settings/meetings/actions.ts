'use server';

import { runMeetings, type MeetingsAction, type MeetingsAnswer } from './change';

// A server action, so Next.js checks that a call comes from this site before it runs. The
// argument is typed for the screen only: it is read again as untrusted input.
export async function meetingsAction(input: MeetingsAction): Promise<MeetingsAnswer> {
  return runMeetings(input);
}
