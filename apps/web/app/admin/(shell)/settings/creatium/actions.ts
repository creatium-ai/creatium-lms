'use server';

import { runCreatium, type CreatiumAction, type CreatiumAnswer } from './change';

// A server action, so Next.js checks that a call comes from this site before it runs. The
// argument is typed for the screen only: it is read again as untrusted input.
export async function creatiumAction(input: CreatiumAction): Promise<CreatiumAnswer> {
  return runCreatium(input);
}
