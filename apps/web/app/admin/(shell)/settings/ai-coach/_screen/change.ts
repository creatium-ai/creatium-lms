import 'server-only';
import { AiCoachBody, PictureBody, type AiCoach } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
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

export type AiCoachPictureResult =
  | AiCoachResult
  /** Someone else changed the picture, so nothing was saved. `coach` is how it is now. */
  | { kind: 'picture_changed'; coach: AiCoachView };

const INVALID = { kind: 'invalid' } as const;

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
  const { isOn, remembers, name, url } = now.data;
  const was = { isOn, remembers, name, url };
  const answer = await saveAiCoach({ ...was, ...change, was });
  if (answer.ok || answer.kind !== 'invalid' || change.remembers !== undefined) {
    return answer;
  }
  // During an update, an older API refuses a field that it does not know.
  const known = { isOn, name, url };
  return saveAiCoach({ ...known, ...change, was: known });
}

// The inputs are read as untrusted, like any server action's.

/** Apply only edited fields to the latest settings. Retry if another admin saved first. */
export async function changeCoach(input: unknown): Promise<AiCoachResult> {
  const change = Change.safeParse(input);
  // A page of the LMS in the coach's frame could act as the learner.
  if (!change.success || (change.data.url && isOwnSite(change.data.url))) {
    return INVALID;
  }
  const answer = await untilNewest(['isOn', 'remembers', 'name', 'url'], () =>
    changeNow(change.data),
  );
  return 'ok' in answer ? outcomeOf(answer) : answer;
}

const isChanged = (answer: ApiResult<AiCoach>): boolean =>
  !answer.ok && answer.kind === 'conflict' && (answer.paths ?? []).includes('picture');

/** Shows what is there now, so that it is replaced only by someone who saw it. */
async function changedMeanwhile(): Promise<AiCoachPictureResult> {
  const now = await readAiCoachToEdit();
  return now.ok ? { kind: 'picture_changed', coach: coachViewOf(now.data) } : notRead(now);
}

const Picture = PictureBody.nullable();
/** The version that the page showed. An older page does not say. */
const Seen = z.uuid().nullable().optional();

/** Sets the picture; null goes back to the one of the install. */
export async function changeCoachPicture(
  input: unknown,
  seenInput?: unknown,
): Promise<AiCoachPictureResult> {
  const [picture, seen] = [Picture.safeParse(input), Seen.safeParse(seenInput)];
  if (!picture.success || !seen.success) {
    return INVALID;
  }
  const answer = await (picture.data
    ? saveAiCoachPicture(picture.data, seen.data)
    : removeAiCoachPicture(seen.data));
  return isChanged(answer) ? changedMeanwhile() : outcomeOf(answer);
}
