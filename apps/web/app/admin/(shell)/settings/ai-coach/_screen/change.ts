import 'server-only';
import { AiCoachBody, PictureBody, type AiCoach } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import type { z } from 'zod';
import type { ApiFailure, ApiResult } from '../../../../../_api/admin-call';
import {
  coachViewOf,
  readAiCoachToEdit,
  removeAiCoachPicture,
  saveAiCoach,
  saveAiCoachPicture,
  type AiCoachView,
} from '../../../../../_api/ai-coach';
import { untilNewest } from '../../../../_form/until-newest';
import { isOwnSite } from '../../../../../(learner)/_home/coach';
import { pictureFailure, type PictureFailure } from '../../../brand/_screen/change';

export type AiCoachResult =
  /** `coach` is how it is now. */
  { kind: 'done'; coach: AiCoachView } | PictureFailure;

const INVALID: AiCoachResult = { kind: 'invalid' };

function outcomeOf(answer: ApiResult<AiCoach>): AiCoachResult {
  if (!answer.ok) {
    return pictureFailure(answer);
  }
  // Every learner page has the coach on it.
  revalidatePath('/', 'layout');
  return { kind: 'done', coach: coachViewOf(answer.data) };
}

/** Nothing was sent, so there is nothing to go and check. */
function notRead(failure: ApiFailure): AiCoachResult {
  const why = pictureFailure(failure);
  return why.kind === 'unreachable' ? { kind: 'failed' } : why;
}

const Change = AiCoachBody.partial().refine((change) => Object.keys(change).length > 0);

/** Puts the change on the coach as it is now, and says how that was. */
async function changeNow(
  change: z.infer<typeof Change>,
): Promise<ApiResult<AiCoach> | AiCoachResult> {
  const now = await readAiCoachToEdit();
  if (!now.ok) {
    return notRead(now);
  }
  const { isOn, name, url } = now.data;
  const was = { isOn, name, url };
  return saveAiCoach({ ...was, ...change, was });
}

// The inputs are read as untrusted, like any server action's.

/**
 * Switches the coach on or off, or sets its name or link: whichever is given. The API replaces all
 * three, so the coach is read again first, and what someone else changed since stays. It takes them
 * only while the coach is as it was read; else the change goes on the newer one.
 */
export async function changeCoach(input: unknown): Promise<AiCoachResult> {
  const change = Change.safeParse(input);
  // A page of the LMS in the coach's frame could act as the learner.
  if (!change.success || (change.data.url && isOwnSite(change.data.url))) {
    return INVALID;
  }
  const answer = await untilNewest(['isOn', 'name', 'url'], () => changeNow(change.data));
  return 'ok' in answer ? outcomeOf(answer) : answer;
}

/** Sets the picture; null goes back to the one of the install. */
export async function changeCoachPicture(input: unknown): Promise<AiCoachResult> {
  if (input === null) {
    return outcomeOf(await removeAiCoachPicture());
  }
  const body = PictureBody.safeParse(input);
  return body.success ? outcomeOf(await saveAiCoachPicture(body.data)) : INVALID;
}
