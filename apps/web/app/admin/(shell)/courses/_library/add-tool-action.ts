'use server';
import { AddLibraryItemBody } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { addLibraryItem } from '../../../../_api/library';
import { expiredChoice } from '../_actions/outcome';
import { LIBRARY_PATH } from './library-state';

export async function addTool(input: unknown): Promise<boolean | 'choice_expired'> {
  const body = AddLibraryItemBody.safeParse(input);
  if (!body.success || !body.data.key || body.data.content.kind !== 'lti') {
    return false;
  }
  const answer = await addLibraryItem(body.data);
  if (answer.ok) {
    revalidatePath(LIBRARY_PATH);
  }
  return !answer.ok && expiredChoice(answer) ? 'choice_expired' : answer.ok;
}
