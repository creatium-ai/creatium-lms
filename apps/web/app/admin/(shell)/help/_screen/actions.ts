'use server';

import { runAsk, type AskAnswer } from './ask';

export async function askAction(input: { subject: string; message: string }): Promise<AskAnswer> {
  return runAsk(input);
}
