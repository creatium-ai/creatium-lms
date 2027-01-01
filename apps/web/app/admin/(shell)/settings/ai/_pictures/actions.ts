'use server';

import { CoursePictureSettingsBody } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { mayBeDone } from '../../../../../_api/may-be-done';
import { savePictureSettings } from '../../../../../_api/made-pictures';
import type { SwitchAnswer } from '../_shared/use-saved-switch';

/** Turns pictures for new courses on or off. The input is read as untrusted. */
export async function picturesAction(forNewCourses: boolean): Promise<SwitchAnswer> {
  const body = CoursePictureSettingsBody.safeParse({ forNewCourses });
  if (!body.success) {
    return 'failed';
  }
  const answer = await savePictureSettings(body.data.forNewCourses);
  if (answer.ok) {
    revalidatePath('/admin/settings/ai');
    return 'saved';
  }
  return mayBeDone(answer) ? 'unsure' : 'failed';
}
