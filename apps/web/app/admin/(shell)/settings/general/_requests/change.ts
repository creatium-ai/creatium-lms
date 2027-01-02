import 'server-only';
import { CourseRequestSettings } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { changeRequestSettings, fetchRequestSettings } from '../../../../../_api/course-requests';
import { pictureFailure, type PictureFailure } from '../../../brand/_screen/change';

const PAGE = '/admin/settings/general';

export type RequestsResult = { kind: 'done'; isOn: boolean } | PictureFailure;

/** The input is read as untrusted, like any server action's. */
export async function changeRequests(input: unknown): Promise<RequestsResult> {
  const body = CourseRequestSettings.safeParse(input);
  if (!body.success) {
    return { kind: 'invalid' };
  }
  const answer = await changeRequestSettings(body.data);
  if (!answer.ok) {
    return pictureFailure(answer);
  }
  revalidatePath(PAGE);
  return { kind: 'done', isOn: answer.data.managersAnswer };
}

/** The setting as it is saved now, for after a change whose answer was lost. */
export async function readRequests(): Promise<boolean | null> {
  const answer = await fetchRequestSettings();
  if (!answer.ok) {
    return null;
  }
  // A change whose answer was lost did not get this far: Back would show the page from before it.
  revalidatePath(PAGE);
  return answer.data.managersAnswer;
}
