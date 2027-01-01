'use server';

import { CompanyLanguageBody } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { changeCompanyLanguage, readMyLanguage } from '../../../../../_api/my-language';
import { mayBeDone } from '../../../../../_api/may-be-done';
import type { Choice, ChoiceWays } from '../../../../../_language/use-choice';

/** The input is read as untrusted, like any server action's. */
export async function saveLanguageAction(language: Choice): ReturnType<ChoiceWays['save']> {
  const body = CompanyLanguageBody.safeParse({ language });
  if (!body.success) {
    return 'failed';
  }
  const answer = await changeCompanyLanguage(body.data);
  if (!answer.ok) {
    return mayBeDone(answer) || answer.kind === 'error' ? 'unsure' : 'failed';
  }
  // Every page the browser keeps was drawn in the old language.
  revalidatePath('/', 'layout');
  return { choice: answer.data.company };
}

export async function readLanguageAction(): ReturnType<ChoiceWays['read']> {
  const answer = await readMyLanguage();
  return answer.ok ? { choice: answer.data.company } : null;
}
