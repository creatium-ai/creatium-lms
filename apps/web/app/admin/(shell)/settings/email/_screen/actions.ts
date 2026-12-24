'use server';

import { runMailAction, type MailAction, type MailAnswer } from './change';

export async function mailAction(input: MailAction): Promise<MailAnswer> {
  return runMailAction(input);
}
