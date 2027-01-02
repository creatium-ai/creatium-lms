'use server';

import { LessonExplanationsBody } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { saveLessonExplanations } from '../../../../../_api/lesson-explanations';
import { mayBeDone } from '../../../../../_api/may-be-done';
import type { SwitchAnswer } from '../_shared/use-saved-switch';

/** Lets learners have a lesson explained, or stops it. The input is read as untrusted. */
export async function explanationsAction(forLearners: boolean): Promise<SwitchAnswer> {
  const body = LessonExplanationsBody.safeParse({ forLearners });
  if (!body.success) {
    return 'failed';
  }
  const answer = await saveLessonExplanations(body.data.forLearners);
  if (answer.ok) {
    revalidatePath('/admin/settings/ai');
    return 'saved';
  }
  return mayBeDone(answer) ? 'unsure' : 'failed';
}
